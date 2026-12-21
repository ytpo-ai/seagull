import { EventEmitter } from 'events';
import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { Tool, ToolDocument } from '../../schemas/tool.schema';
import { Toolkit, ToolkitDocument } from '../../schemas/toolkit.schema';
import { ToolExecution, ToolExecutionDocument } from '../../schemas/tool-execution.schema';
import { Agent, AgentDocument } from '../../schemas/agent.schema';
import { BUILTIN_TOOLS, IMPLEMENTED_TOOL_IDS, INITIAL_BUILTIN_FOR_ALL_BOTS_TOOL_IDS } from './builtin-tool-catalog';
import { buildBuiltinToolMetadata, getToolkitDisplayName, inferNamespaceFromToolId, inferProviderFromToolId, inferResourceAndAction, inferToolkitAuthStrategy, inferToolkitFromToolId, inferToolkitIdFromToolId, normalizeStringArray, parseToolIdentity } from './tool-identity.util';

interface ToolRouterQuery {
  provider?: string;
  domain?: string;
  namespace?: string;
  resource?: string;
  action?: string;
  capability?: string;
  limit?: number;
}

interface ToolRegistryQuery {
  provider?: string;
  toolkitId?: string;
  namespace?: string;
  resource?: string;
  action?: string;
  category?: string;
  capability?: string;
  enabled?: string | boolean;
}

interface ToolkitRegistryQuery {
  provider?: string;
  namespace?: string;
  status?: string;
}

export interface ToolInputContract {
  toolId: string;
  schema: Record<string, unknown>;
}

/** REQ-0252：注入到 MCP 投影层 inputSchema 的可选字段 `botSessionAuth` 的固定 description。 */
export const BOT_SESSION_AUTH_DESCRIPTION =
  'Bot 会话鉴权标记（seagull-bot-token 生成，见 bot-{no} 身份 skill）。可选，仅 MCP 层识别并剥离，不进工具实现。';

@Injectable()
export class ToolRegistryService {
  private readonly logger = new Logger(ToolRegistryService.name);

  /**
   * 工具 CRUD 变更事件（REQ-0253）：create/update/delete 成功落库后 emit `'changed'`，
   * 供 `McpService` 订阅并向已连接的 SSE 客户端广播 `notifications/tools/list_changed`。
   * 事件无载荷；订阅方收到后重算工具投影并广播。
   */
  readonly toolsChanged = new EventEmitter();

  constructor(
    @InjectModel(Tool.name) private readonly toolModel: Model<ToolDocument>,
    @InjectModel(Toolkit.name) private readonly toolkitModel: Model<ToolkitDocument>,
    @InjectModel(ToolExecution.name) private readonly executionModel: Model<ToolExecutionDocument>,
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
  ) {}

  async seedBuiltinTools(mode: 'sync' | 'append' = 'sync'): Promise<void> {
    await this.initializeBuiltinTools(mode);
  }
  private buildToolkitView(toolkit: Toolkit) {
    const base = (toolkit as any)?.toObject ? (toolkit as any).toObject() : toolkit;
    return {
      ...base,
      id: toolkit.id,
      provider: toolkit.provider,
      namespace: toolkit.namespace,
      status: toolkit.status || 'active',
      version: toolkit.version || 'v1',
      authStrategy: toolkit.authStrategy || inferToolkitAuthStrategy(toolkit.provider, toolkit.namespace),
    };
  }
  private async upsertToolkit(toolkitData: {
    id: string;
    provider: string;
    namespace: string;
    toolkit?: string;
    name: string;
    description?: string;
  }): Promise<void> {
    await this.toolkitModel
      .updateOne(
        { id: toolkitData.id },
        {
          $set: {
            provider: toolkitData.provider,
            namespace: toolkitData.namespace,
            name: toolkitData.name,
            description: toolkitData.description || '',
            version: 'v1',
            status: 'active',
            authStrategy: inferToolkitAuthStrategy(toolkitData.provider, toolkitData.namespace, toolkitData.toolkit),
            metadata: {
              source: 'tool-registry',
              toolkit: toolkitData.toolkit || '',
            },
          },
          $setOnInsert: {
            id: toolkitData.id,
          },
        },
        { upsert: true },
      )
      .exec();
  }
  private async syncToolkitsFromTools(mode: 'sync' | 'append' = 'sync'): Promise<void> {
    const tools = await this.toolModel
      .find({ enabled: { $ne: false } })
      .select({ id: 1, canonicalId: 1 })
      .lean()
      .exec();
    const toolkitMap = new Map<string, { id: string; provider: string; namespace: string; toolkit: string }>();
    for (const tool of tools as any[]) {
      const toolId = String(tool.canonicalId || tool.id || '').trim();
      const identity = parseToolIdentity(toolId);
      const provider = identity.provider;
      const namespace = identity.namespace;
      const toolkit = identity.toolkit;
      const toolkitId = identity.toolkitId;
      if (!toolkitId || !provider || !namespace) continue;
      toolkitMap.set(toolkitId, { id: toolkitId, provider, namespace, toolkit });
    }

    for (const toolkit of toolkitMap.values()) {
      await this.upsertToolkit({
        id: toolkit.id,
        provider: toolkit.provider,
        namespace: toolkit.namespace,
        toolkit: toolkit.toolkit,
        name: getToolkitDisplayName(toolkit.toolkit),
        description: `Toolkit for ${toolkit.namespace}/${toolkit.toolkit} (${toolkit.provider})`,
      });
    }

    if (mode === 'sync') {
      const activeToolkitIds = Array.from(toolkitMap.keys());
      await this.toolkitModel
        .updateMany(
          activeToolkitIds.length ? { id: { $nin: activeToolkitIds } } : {},
          { $set: { status: 'deprecated' } },
        )
        .exec();
    }
  }
  private normalizeBooleanQuery(value?: string | boolean): boolean | undefined {
    if (typeof value === 'boolean') return value;
    if (typeof value !== 'string') return undefined;
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
    return undefined;
  }
  private parsePositiveInt(raw: unknown, fallback: number): number {
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) return fallback;
    return Math.floor(num);
  }
  private toToolView(tool: Tool) {
    const base = (tool as any)?.toObject ? (tool as any).toObject() : tool;
    const toolId = tool.canonicalId || tool.id;
    const identity = parseToolIdentity(toolId);
    const provider = identity.provider;
    const namespace = identity.namespace;
    return {
      ...base,
      legacyToolId: tool.id,
      toolId,
      provider,
      namespace,
      toolkitId: identity.toolkitId,
      capabilitySet: tool.capabilitySet || [],
      status: tool.status || 'active',
    };
  }
  private async alignStoredToolMetadata(): Promise<void> {
    const tools = await this.toolModel
      .find()
      .select({ id: 1, canonicalId: 1, provider: 1, namespace: 1, toolkitId: 1, resource: 1, action: 1 })
      .lean()
      .exec();

    for (const tool of tools as any[]) {
      const toolId = String(tool.canonicalId || tool.id || '').trim();
      if (!toolId) continue;
      const identity = parseToolIdentity(toolId);
      const update: Record<string, unknown> = {};
      if (String(tool.provider || '') !== identity.provider) update.provider = identity.provider;
      if (String(tool.namespace || '') !== identity.namespace) update.namespace = identity.namespace;
      if (String(tool.toolkitId || '') !== identity.toolkitId) update.toolkitId = identity.toolkitId;
      if (String(tool.resource || '') !== identity.resource) update.resource = identity.resource;
      if (String(tool.action || '') !== identity.action) update.action = identity.action;
      if (!Object.keys(update).length) continue;
      await this.toolModel.updateOne({ _id: (tool as any)._id }, { $set: update }).exec();
    }
  }
  private toExecutionView(execution: ToolExecution) {
    const base = (execution as any)?.toObject ? (execution as any).toObject() : execution;
    const legacyToolId = String(base.toolId || '');
    const resolvedToolId = String(base.resolvedToolId || legacyToolId);
    return {
      ...base,
      legacyToolId,
      toolId: resolvedToolId,
      resolvedToolId,
      requestedToolId: base.requestedToolId || resolvedToolId,
      traceId: base.traceId || base.id,
      authMode: base.authMode,
      tokenJti: base.tokenJti,
      originSessionId: base.originSessionId,
    };
  }
  private async initializeBuiltinTools(mode: 'sync' | 'append' = 'sync') {
    const builtinTools = BUILTIN_TOOLS;

    for (const toolData of builtinTools) {
      const metadata = buildBuiltinToolMetadata(toolData);
      const existingTool = await this.toolModel.findOne({ id: toolData.id }).exec();
      if (!existingTool) {
        const tool = new this.toolModel({
          ...toolData,
          ...metadata,
        });
        await tool.save();
        await this.upsertToolkit({
          id: metadata.toolkitId,
          provider: metadata.provider,
          namespace: metadata.namespace,
          toolkit: inferToolkitFromToolId(metadata.canonicalId),
          name: getToolkitDisplayName(inferToolkitFromToolId(metadata.canonicalId)),
          description: `Toolkit for ${metadata.namespace}/${inferToolkitFromToolId(metadata.canonicalId)} (${metadata.provider})`,
        });
        this.logger.log(`已注册内置工具: ${toolData.name}`);
        continue;
      }

      if (mode === 'append') {
        continue;
      }

      await this.toolModel
        .updateOne(
          { id: toolData.id },
          {
            $set: {
              ...metadata,
              name: toolData.name,
              description: toolData.description,
              prompt: toolData.prompt,
              type: toolData.type,
              category: toolData.category,
              terminal: (toolData as any).terminal ?? false,
              requiredPermissions: toolData.requiredPermissions,
              tokenCost: toolData.tokenCost,
              debugInput: (toolData as any).debugInput,
              implementation: toolData.implementation,
            },
          },
        )
        .exec();

      await this.upsertToolkit({
        id: metadata.toolkitId,
        provider: metadata.provider,
        namespace: metadata.namespace,
        toolkit: inferToolkitFromToolId(metadata.canonicalId),
        name: getToolkitDisplayName(inferToolkitFromToolId(metadata.canonicalId)),
        description: `Toolkit for ${metadata.namespace}/${inferToolkitFromToolId(metadata.canonicalId)} (${metadata.provider})`,
      });
    }

    if (mode === 'sync') {
      await this.alignStoredToolMetadata();
      await this.backfillBuiltinForAllBots();
    }
    await this.syncToolkitsFromTools(mode);

    const implementedToolIds = new Set(IMPLEMENTED_TOOL_IDS);
    const missingImplementations = builtinTools
      .map((tool) => tool.id)
      .filter((toolId) => !implementedToolIds.has(toolId));
    if (missingImplementations.length) {
      this.logger.error(`Builtin tools missing implementation: ${missingImplementations.join(', ')}`);
    }

    const persistedBuiltIns = await this.toolModel
      .find({ 'implementation.type': 'built_in' })
      .select({ id: 1, _id: 0 })
      .lean()
      .exec();
    const unresolvedPersisted = persistedBuiltIns
      .map((tool) => String((tool as any).id || '').trim())
      .filter(Boolean)
      .filter((toolId) => !implementedToolIds.has(toolId));
    if (unresolvedPersisted.length) {
      this.logger.warn(`Persisted built-in tools without implementation: ${unresolvedPersisted.join(', ')}`);
    }

  }
  /**
   * 回填 `builtinForAllBots`（仅对字段缺失的历史数据，一次性）：
   * 内置工具按 catalog 初始值 / 旧 `authFree` 判定，其余置 false。
   * 字段已存在（含页面勾选结果）一律不覆盖，保证管理端设置持久。
   */
  private async backfillBuiltinForAllBots(): Promise<void> {
    const missingDocs = await this.toolModel
      .find({ builtinForAllBots: { $exists: false } })
      .select({ id: 1, authFree: 1 })
      .lean()
      .exec();
    if (!missingDocs.length) {
      return;
    }
    for (const doc of missingDocs as any[]) {
      const toolId = String(doc?.id || '').trim();
      if (!toolId) continue;
      const value = INITIAL_BUILTIN_FOR_ALL_BOTS_TOOL_IDS.has(toolId) || doc?.authFree === true;
      await this.toolModel.updateOne({ id: toolId }, { $set: { builtinForAllBots: value } }).exec();
    }
    this.logger.log(`回填 builtinForAllBots: ${missingDocs.length} 个工具`);
  }
  /**
   * 全员默认工具 ID 列表（运行时唯一来源）。
   * 供 agent 工具解析 / MCP tools list / 工具执行鉴权动态合并，替代旧的静态 `AUTH_FREE_TOOL_IDS`。
   */
  async getBuiltinForAllBotsToolIds(): Promise<string[]> {
    const tools = await this.toolModel
      .find({
        builtinForAllBots: true,
        enabled: { $ne: false },
        status: { $ne: 'deprecated' },
      })
      .select({ id: 1, canonicalId: 1 })
      .lean()
      .exec();
    return Array.from(
      new Set(
        (tools as any[])
          .map((tool) => String(tool?.canonicalId || tool?.id || '').trim())
          .filter(Boolean),
      ),
    );
  }
  async getAllTools(): Promise<Tool[]> {
    return this.toolModel.find().sort({ category: 1, name: 1 }).exec();
  }
  async getAllToolsView(): Promise<any[]> {
    const tools = await this.getAllTools();
    return tools.map((tool) => this.toToolView(tool));
  }
  async getToolkits(query: ToolkitRegistryQuery = {}): Promise<any[]> {
    const provider = String(query.provider || '').trim().toLowerCase();
    const namespace = String(query.namespace || '').trim().toLowerCase();
    const status = String(query.status || '').trim().toLowerCase();
    const rows = await this.toolkitModel.find().sort({ provider: 1, namespace: 1 }).exec();
    return rows
      .map((toolkit) => this.buildToolkitView(toolkit))
      .filter((toolkit) => !provider || String(toolkit.provider).toLowerCase() === provider)
      .filter((toolkit) => !namespace || String(toolkit.namespace).toLowerCase() === namespace)
      .filter((toolkit) => !status || String(toolkit.status).toLowerCase() === status);
  }
  async getToolkit(id: string): Promise<any | null> {
    const toolkit = await this.toolkitModel.findOne({ id: String(id || '').trim() }).exec();
    if (!toolkit) return null;
    return this.buildToolkitView(toolkit);
  }
  async getToolRegistry(query: ToolRegistryQuery): Promise<
    Array<{
      legacyToolId: string;
      toolId: string;
      name: string;
      description: string;
      prompt?: string;
      category: string;
      provider: string;
      toolkitId?: string;
      namespace: string;
      resource?: string;
      action?: string;
      enabled: boolean;
      type: Tool['type'];
      requiredPermissions: Tool['requiredPermissions'];
      builtinForAllBots: boolean;
      capabilitySet: string[];
      tokenCost?: number;
      debugInput?: any;
    }>
  > {
    const tools = await this.getAllTools();
    const providerFilter = String(query.provider || '').trim().toLowerCase();
    const toolkitIdFilter = String(query.toolkitId || '').trim().toLowerCase();
    const namespaceFilter = String(query.namespace || '').trim().toLowerCase();
    const resourceFilter = String(query.resource || '').trim().toLowerCase();
    const actionFilter = String(query.action || '').trim().toLowerCase();
    const categoryFilter = String(query.category || '').trim().toLowerCase();
    const capabilityFilter = String(query.capability || '').trim().toLowerCase();
    const enabledFilter = this.normalizeBooleanQuery(query.enabled);

    return tools
      .map((tool) => {
        const toolId = tool.canonicalId || tool.id;
        const identity = parseToolIdentity(toolId);
        return {
          legacyToolId: tool.id,
          toolId,
          name: tool.name,
          description: tool.description,
          prompt: typeof tool.prompt === 'string' ? tool.prompt : undefined,
          category: tool.category,
          provider: identity.provider,
          toolkitId: identity.toolkitId,
          namespace: identity.namespace,
          resource: tool.resource || identity.resource,
          action: tool.action || identity.action,
          enabled: tool.enabled !== false,
          type: tool.type,
          requiredPermissions: tool.requiredPermissions || [],
          builtinForAllBots: (tool as any).builtinForAllBots === true,
          capabilitySet: tool.capabilitySet || [],
          tokenCost: tool.tokenCost,
          debugInput: (tool as any).debugInput,
        };
      })
      .filter((tool) => !providerFilter || tool.provider === providerFilter)
      .filter((tool) => !toolkitIdFilter || (tool.toolkitId || '').toLowerCase() === toolkitIdFilter)
      .filter((tool) => !namespaceFilter || tool.namespace === namespaceFilter)
      .filter((tool) => !resourceFilter || (tool.resource || '').toLowerCase() === resourceFilter)
      .filter((tool) => !actionFilter || (tool.action || '').toLowerCase() === actionFilter)
      .filter((tool) => !categoryFilter || tool.category.toLowerCase() === categoryFilter)
      .filter((tool) =>
        !capabilityFilter || tool.capabilitySet.some((capability) => capability.toLowerCase() === capabilityFilter),
      )
      .filter((tool) => enabledFilter === undefined || tool.enabled === enabledFilter)
      .sort((a, b) => a.toolId.localeCompare(b.toolId));
  }
  async getTopKToolRoutes(query: ToolRouterQuery): Promise<
    Array<{
      toolId: string;
      provider: string;
      namespace: string;
      action?: string;
      score: number;
      reason: string;
    }>
  > {
    const namespace = String(query.namespace || query.domain || '').trim();
    const limit = Math.min(this.parsePositiveInt(query.limit, 5), 20);
    const tools = await this.getToolRegistry({
      provider: query.provider,
      namespace: namespace || undefined,
      resource: query.resource,
      action: query.action,
      capability: query.capability,
      enabled: true,
    });

    const metricRows = await this.executionModel
      .aggregate([
        {
          $match: {
            timestamp: {
              $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
            },
          },
        },
        {
          $group: {
            _id: { $ifNull: ['$resolvedToolId', '$toolId'] },
            total: { $sum: 1 },
            successRate: { $avg: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
            avgExecutionTime: { $avg: '$executionTime' },
          },
        },
      ])
      .exec();

    const metricMap = new Map<string, { total: number; successRate: number; avgExecutionTime: number }>();
    for (const row of metricRows) {
      metricMap.set(String((row as any)._id || ''), {
        total: Number((row as any).total || 0),
        successRate: Number((row as any).successRate || 0),
        avgExecutionTime: Number((row as any).avgExecutionTime || 0),
      });
    }

    const ranked = tools
      .map((tool) => {
        const metrics = metricMap.get(tool.toolId) || { total: 0, successRate: 0.9, avgExecutionTime: 1000 };
        const successScore = Math.max(0, Math.min(60, metrics.successRate * 60));
        const latencyScore = Math.max(0, 20 - Math.min(metrics.avgExecutionTime, 10000) / 500);
        const volumeScore = Math.min(10, Math.log10(metrics.total + 1) * 5);
        const costPenalty = Math.min(10, Math.max(0, Number(tool.tokenCost || 0) / 5));
        const score = Number((successScore + latencyScore + volumeScore - costPenalty).toFixed(2));
        return {
          tool,
          score,
          reason: `success=${(metrics.successRate * 100).toFixed(1)}%, latency=${Math.round(metrics.avgExecutionTime)}ms, volume=${metrics.total}`,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((item) => ({
        toolId: item.tool.toolId,
        provider: item.tool.provider,
        namespace: item.tool.namespace,
        action: item.tool.action,
        score: item.score,
        reason: item.reason,
      }));

    return ranked;
  }
  async getTool(toolId: string): Promise<Tool | null> {
    return this.toolModel
      .findOne({
        $or: [{ id: toolId }, { canonicalId: toolId }],
      })
      .exec();
  }
  async getToolView(toolId: string): Promise<any | null> {
    const tool = await this.getTool(toolId);
    if (!tool) return null;
    return this.toToolView(tool);
  }
  async getToolInputContract(toolId: string): Promise<ToolInputContract | null> {
    const tool = await this.getTool(toolId);
    if (!tool) return null;
    const schema = this.normalizeToolInputSchema((tool as any).inputSchema, (tool as any).implementation?.parameters);
    if (!schema) return null;
    return {
      toolId: String(tool.canonicalId || tool.id || '').trim(),
      schema: this.injectBotSessionAuth(schema),
    };
  }
  /**
   * 把一个工具投影成 MCP `tools/list` 条目（REQ-0174）。
   * `name` = canonicalId || id（含 `.`/`-`），`inputSchema` 复用 {@link normalizeToolInputSchema}。
   * @param tool - 已加载的工具文档。
   * @returns MCP 工具条目（name / description / inputSchema）。
   */
  toMcpTool(tool: Tool): { name: string; description: string; inputSchema: Record<string, unknown> } {
    const name = String(tool.canonicalId || tool.id || '').trim();
    const schema = this.normalizeToolInputSchema((tool as any).inputSchema, (tool as any).implementation?.parameters);
    const inputSchema =
      schema && Object.keys(schema).length > 0 ? schema : { type: 'object', properties: {} };
    return {
      name,
      description: String(tool.description || '').trim(),
      inputSchema: this.injectBotSessionAuth(inputSchema),
    };
  }
  /**
   * 向 MCP 投影层的 inputSchema 注入可选字段 `botSessionAuth`（REQ-0252）。
   * 仅出现在 tools/list 与 show-schema 契约，不进工具存储 schema / 实现参数；
   * `mcp.service` 在 callTool 前剥离该字段，工具实现无感知。不改 `required`。
   */
  private injectBotSessionAuth(schema: Record<string, unknown>): Record<string, unknown> {
    const source = schema && typeof schema === 'object' ? schema : {};
    const sourceProperties =
      source.properties && typeof source.properties === 'object'
        ? (source.properties as Record<string, unknown>)
        : {};
    return {
      ...source,
      type: source.type || 'object',
      properties: {
        ...sourceProperties,
        botSessionAuth: {
          type: 'string',
          description: BOT_SESSION_AUTH_DESCRIPTION,
        },
      },
    };
  }
  async getToolsByIds(toolIds: string[]): Promise<Tool[]> {
    if (!toolIds.length) return [];
    const normalizedToolIds = Array.from(new Set(toolIds.map((item) => String(item || '').trim()).filter(Boolean)));
    return this.toolModel
      .find({
        enabled: { $ne: false },
        $or: [{ id: { $in: normalizedToolIds } }, { canonicalId: { $in: normalizedToolIds } }],
      })
      .exec();
  }
  async createTool(toolData: Omit<Tool, 'id' | 'createdAt' | 'updatedAt'>): Promise<Tool> {
    const canonicalId = toolData.canonicalId || `internal.custom.${uuidv4().slice(0, 8)}`;
    const identity = parseToolIdentity(canonicalId);
    const provider = toolData.provider || identity.provider;
    const namespace = toolData.namespace || identity.namespace;
    const { resource, action } = inferResourceAndAction(canonicalId);
    const newTool = new this.toolModel({
      ...toolData,
      id: uuidv4(),
      canonicalId,
      provider,
      namespace,
      resource: toolData.resource || resource,
      action: toolData.action || action,
      toolkitId: toolData.toolkitId || inferToolkitIdFromToolId(canonicalId),
      status: toolData.status || 'active',
      aliases: toolData.aliases || [],
      inputSchema: toolData.inputSchema || toolData.implementation?.parameters || {},
      outputSchema: toolData.outputSchema || {},
    });
    const saved = await newTool.save();
    this.toolsChanged.emit('changed');
    return saved;
  }
  async updateTool(toolId: string, updates: Partial<Tool>): Promise<Tool | null> {
    const updated = await this.toolModel
      .findOneAndUpdate({ $or: [{ id: toolId }, { canonicalId: toolId }] }, { ...updates, updatedAt: new Date() }, { new: true })
      .exec();
    if (updated) {
      this.toolsChanged.emit('changed');
    }
    return updated;
  }
  async deleteTool(toolId: string): Promise<boolean> {
    const result = await this.toolModel.findOneAndDelete({ $or: [{ id: toolId }, { canonicalId: toolId }] }).exec();
    if (result) {
      this.toolsChanged.emit('changed');
    }
    return !!result;
  }
  async getToolExecutions(agentId?: string, toolId?: string): Promise<any[]> {
    const filter: any = {};
    if (agentId) filter.agentId = agentId;
    if (toolId) {
      filter.$or = [{ toolId }, { resolvedToolId: toolId }, { requestedToolId: toolId }];
    }
    const executions = await this.executionModel.find(filter).sort({ timestamp: -1 }).exec();
    return executions.map((execution) => this.toExecutionView(execution as any));
  }

  async getToolExecutionsPage(query: {
    page?: string | number;
    pageSize?: string | number;
    sort?: string;
    status?: string;
    agentId?: string;
    toolId?: string;
    from?: string;
    to?: string;
  }): Promise<any> {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
    const filter: any = {};
    if (query.status) filter.status = query.status;
    if (query.agentId) filter.agentId = query.agentId;
    if (query.toolId) {
      filter.$or = [{ toolId: query.toolId }, { resolvedToolId: query.toolId }, { requestedToolId: query.toolId }];
    }
    if (query.from || query.to) {
      filter.timestamp = {};
      if (query.from) filter.timestamp.$gte = new Date(query.from);
      if (query.to) filter.timestamp.$lte = new Date(query.to);
    }

    const sortDirection = query.sort === 'timestamp:asc' ? 1 : -1;
    const [total, rows] = await Promise.all([
      this.executionModel.countDocuments(filter).exec(),
      this.executionModel
        .find(filter)
        .sort({ timestamp: sortDirection })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .exec(),
    ]);

    const views = rows.map((execution) => this.toExecutionView(execution as any));
    const items = await this.enrichExecutionViews(views);

    return {
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
      items,
    };
  }

  /** 富化执行视图的 toolName/agentName（查不到回退 undefined，前端回退 id）。 */
  private async enrichExecutionViews(views: any[]): Promise<any[]> {
    const toolIds = Array.from(new Set(views.map((view) => String(view.toolId || '')).filter(Boolean)));
    const agentIds = Array.from(new Set(views.map((view) => String(view.agentId || '')).filter(Boolean)));

    const [tools, agents] = await Promise.all([
      toolIds.length
        ? this.toolModel.find({ $or: [{ id: { $in: toolIds } }, { canonicalId: { $in: toolIds } }] }).exec()
        : [],
      agentIds.length ? this.agentModel.find({ id: { $in: agentIds } }).exec() : [],
    ]);

    const toolNameMap = new Map<string, string>();
    for (const tool of tools) {
      if (tool.id) toolNameMap.set(String(tool.id), tool.name);
      const canonicalId = (tool as any)?.canonicalId;
      if (canonicalId) toolNameMap.set(String(canonicalId), tool.name);
    }
    const agentNameMap = new Map<string, string>();
    for (const agent of agents) {
      if (agent.id) agentNameMap.set(String(agent.id), agent.name);
    }

    return views.map((view) => ({
      ...view,
      toolName: toolNameMap.get(String(view.toolId)) || undefined,
      agentName: agentNameMap.get(String(view.agentId)) || undefined,
    }));
  }

  async getToolExecutionSummary(): Promise<any> {
    const dayMs = 24 * 60 * 60 * 1000;
    const now = Date.now();

    const [last24hCount, rows] = await Promise.all([
      this.executionModel.countDocuments({ timestamp: { $gte: new Date(now - dayMs) } }).exec(),
      this.executionModel
        .aggregate([
          {
            $group: {
              _id: { $ifNull: ['$resolvedToolId', '$toolId'] },
              count: { $sum: 1 },
              successCount: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
              lastExecutedAt: { $max: '$timestamp' },
            },
          },
        ])
        .exec(),
    ]);

    let totalExecutions = 0;
    let totalSuccess = 0;
    const perTool = (rows as any[]).map((row) => {
      const toolId = String(row?._id ?? '');
      const count = Number(row?.count || 0);
      const successCount = Number(row?.successCount || 0);
      totalExecutions += count;
      totalSuccess += successCount;
      return {
        toolId,
        count,
        successCount,
        successRate: count > 0 ? successCount / count : 0,
        lastExecutedAt: row?.lastExecutedAt,
      };
    });

    return {
      totalExecutions,
      successRate: totalExecutions > 0 ? totalSuccess / totalExecutions : 0,
      last24hCount,
      perTool,
    };
  }

  async getToolExecutionStats(): Promise<any> {
    const rows = await this.executionModel
      .aggregate([
        {
          $group: {
            _id: { $ifNull: ['$resolvedToolId', '$toolId'] },
            totalExecutions: { $sum: 1 },
            failedExecutions: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
            totalCost: { $sum: '$tokenCost' },
            avgExecutionTime: { $avg: '$executionTime' },
            successRate: { $avg: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          },
        },
      ])
      .exec();

    const failureRows = await this.executionModel
      .aggregate([
        {
          $match: {
            status: 'failed',
          },
        },
        {
          $group: {
            _id: {
              toolId: { $ifNull: ['$resolvedToolId', '$toolId'] },
              errorCode: { $ifNull: ['$errorCode', 'TOOL_EXECUTION_FAILED'] },
            },
            count: { $sum: 1 },
          },
        },
      ])
      .exec();

    const failureByTool = new Map<string, Array<{ errorCode: string; count: number }>>();
    for (const row of failureRows as any[]) {
      const toolId = String(row?._id?.toolId || 'unknown');
      const errorCode = String(row?._id?.errorCode || 'TOOL_EXECUTION_FAILED');
      const bucket = failureByTool.get(toolId) || [];
      bucket.push({ errorCode, count: Number(row?.count || 0) });
      failureByTool.set(toolId, bucket);
    }

    return rows.map((row) => {
      const { _id, ...rest } = row;
      const toolId = String(_id);
      const failureReasons = (failureByTool.get(toolId) || []).sort((a, b) => b.count - a.count);
      const successRate = Number((rest as any).successRate || 0);
      const avgExecutionTime = Number((rest as any).avgExecutionTime || 0);
      const totalExecutions = Number((rest as any).totalExecutions || 0);
      const healthScore = Math.max(
        0,
        Math.min(
          100,
          Math.round(successRate * 70 + Math.max(0, 20 - Math.min(avgExecutionTime, 10000) / 500) + Math.min(10, Math.log10(totalExecutions + 1) * 5)),
        ),
      );
      return {
        ...rest,
        toolId,
        failureReasons,
        healthScore,
      };
    });
  }

  private normalizeToolInputSchema(inputSchema?: any, implParams?: any): Record<string, unknown> {
    const schemaCandidate = this.toJsonSchemaObject(inputSchema);
    if (schemaCandidate) {
      return schemaCandidate;
    }
    return this.toJsonSchemaObject(implParams) || {};
  }

  private toJsonSchemaObject(raw: any): Record<string, unknown> | null {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.type === 'object' && raw.properties && typeof raw.properties === 'object') {
      return raw as Record<string, unknown>;
    }
    if (typeof raw === 'object' && !Array.isArray(raw)) {
      return {
        type: 'object',
        properties: Object.entries(raw).reduce(
          (acc, [key, value]) => {
            const normalizedKey = String(key || '').trim();
            if (!normalizedKey) return acc;
            // 简写格式：{ paramName: 'string' } → { paramName: { type: 'string' } }
            if (typeof value === 'string') {
              acc[normalizedKey] = { type: value.trim().toLowerCase() || 'string' };
              return acc;
            }
            if (!value || typeof value !== 'object') return acc;
            const descriptor = value as any;
            acc[normalizedKey] = {
              type: descriptor.type || (Array.isArray(descriptor.enum) ? 'string' : 'string'),
              description: descriptor.description,
              enum: descriptor.enum,
            };
            return acc;
          },
          {} as Record<string, unknown>,
        ),
      };
    }
    return null;
  }

}
