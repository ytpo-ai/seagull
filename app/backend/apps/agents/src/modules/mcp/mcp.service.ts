import { createHash } from 'crypto';
import { ForbiddenException, Injectable, Logger, OnModuleDestroy, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Response } from 'express';
import { Model, Types } from 'mongoose';
import { Agent, AgentDocument } from '../../schemas/agent.schema';
import { ConnectorClientService } from '../connectors/connector-client/connector-client.service';
import { SeatClaimService } from '../connectors/seat-claim/seat-claim.service';
import { ToolRegistryService } from '../tools/tool-registry.service';
import { ToolExecutionService } from '../tools/tool-execution.service';
import type { CallToolResult, McpAuthContext, McpExecutionAuth, McpTool } from './mcp.types';
import { McpRpcError } from './mcp.types';

/** `initialize` 协商时回显的协议版本（不含未知版本）。 */
const SUPPORTED_PROTOCOL_VERSIONS = ['2024-11-05', '2025-03-26', '2025-06-18'];

/** SSE 指纹 poll 间隔（主动检测全局工具投影变化，REQ-0253）。 */
const FINGERPRINT_POLL_INTERVAL_MS = 30_000;

/** SSE 心跳间隔（保持连接、穿透代理空闲超时）。 */
const SSE_HEARTBEAT_INTERVAL_MS = 15_000;

/** JSON-RPC 协议级错误响应（与工具级失败 `isError` 区分）。 */
export function rpcError(
  id: string | number | null,
  code: number,
  message: string,
): Record<string, unknown> {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

/**
 * Seagull MCP 端点（REQ-0174）领域服务：JSON-RPC 方法实现 + 工具集合/执行委托。
 * 复用 `ToolRegistryService`（工具投影）与 `ToolExecutionService`（执行 + 鉴权），
 * 鉴权上下文由 controller 预先解析后传入。
 */
@Injectable()
export class McpService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(McpService.name);
  private readonly serverInfo = { name: 'seagull', version: '1.0.0' };

  /** SSE 连接表：agentId → 活跃的 SSE `Response` 集合（REQ-0253）。 */
  private readonly sseConnections = new Map<string, Set<Response>>();

  /** 全局工具投影指纹（上一次 poll 结果），用于检测投影层变更。 */
  private lastFingerprint?: string;

  /** 指纹 poll 定时器句柄。 */
  private pollTimer?: NodeJS.Timeout;

  constructor(
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
    private readonly toolRegistryService: ToolRegistryService,
    private readonly toolExecutionService: ToolExecutionService,
    private readonly connectorClientService: ConnectorClientService,
    private readonly seatClaimService: SeatClaimService,
  ) {}

  onModuleInit(): void {
    // 订阅工具 CRUD 变更：成功后广播 `tools/list_changed`。
    this.toolRegistryService.toolsChanged.on('changed', () => this.notifyToolsChanged());
    // 主动 poll：重算全局工具投影指纹，变化时广播（覆盖 relay 隔离 / 重启后投影变化）。
    this.pollTimer = setInterval(() => {
      void this.pollFingerprint();
    }, FINGERPRINT_POLL_INTERVAL_MS);
    // 建立初始指纹基线（避免启动后首次 poll 误报）。
    void this.pollFingerprint();
  }

  onModuleDestroy(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
    this.toolRegistryService.toolsChanged.removeAllListeners('changed');
    for (const [, connections] of this.sseConnections) {
      for (const res of connections) {
        try {
          res.end();
        } catch {
          // 忽略已关闭连接。
        }
      }
    }
    this.sseConnections.clear();
  }

  /** `initialize`：协议版本协商 + 能力声明（本版仅 `tools`）。 */
  initialize(params?: { protocolVersion?: string }): Record<string, unknown> {
    const requested = String(params?.protocolVersion || '').trim();
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
      ? requested
      : '2024-11-05';
    return {
      protocolVersion,
      capabilities: { tools: {} },
      serverInfo: this.serverInfo,
    };
  }

  /** `tools/list`：按 bot 的工具集合返回（agent.tools ∪ builtinForAllBots）。 */
  async listTools(auth: McpAuthContext): Promise<{ tools: McpTool[] }> {
    const toolIds = await this.resolveToolIds(auth);
    const tools = await this.toolRegistryService.getToolsByIds([...toolIds]);
    return { tools: tools.map((tool) => this.toolRegistryService.toMcpTool(tool)) };
  }

  /** `tools/call`：委托 `ToolExecutionService.executeTool`；工具级失败映射为 `isError: true`。 */
  async callTool(auth: McpAuthContext, name: unknown, args: unknown): Promise<CallToolResult> {
    if (typeof name !== 'string' || name.trim() === '') {
      throw new McpRpcError(-32602, 'Invalid params: missing tool name');
    }
    const { agentId, parameters, executionAuth } = this.resolveCallTarget(auth, args);
    try {
      const execution = await this.toolExecutionService.executeTool(
        name.trim(),
        agentId,
        parameters,
        undefined,
        { auth: executionAuth },
      );
      const plain = this.toPlain(execution);
      return {
        content: [{ type: 'text', text: JSON.stringify(plain?.result ?? plain ?? null) }],
        isError: false,
      };
    } catch (error) {
      return {
        content: [
          {
            type: 'text',
            text: error instanceof Error ? error.message : String(error || 'unknown error'),
          },
        ],
        isError: true,
      };
    }
  }

  /**
   * 按 JSON-RPC method 分发到 MCP 领域方法，返回标准 JSON-RPC 响应。
   * controller 统一解析鉴权上下文后调用本方法，`/api/v1/mcp` 与 `/v1/bots/:agentBotId/mcp`
   * 两条路由复用同一分发逻辑。
   */
  async dispatch(
    auth: McpAuthContext,
    method: string,
    params: unknown,
    id: string | number,
  ): Promise<Record<string, unknown>> {
    switch (method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id,
          result: this.initialize(params as { protocolVersion?: string } | undefined),
        };
      case 'tools/list':
        return { jsonrpc: '2.0', id, result: await this.listTools(auth) };
      case 'tools/call': {
        const p = (params ?? {}) as { name?: unknown; arguments?: unknown };
        return { jsonrpc: '2.0', id, result: await this.callTool(auth, p.name, p.arguments) };
      }
      default:
        return rpcError(id, -32601, 'Method not found');
    }
  }

  /** bot key 鉴权时的活跃性校验（`agent-api-key` 要求 agent active，REQ-0168）。 */
  async isActiveAgent(agentId: string): Promise<boolean> {
    const agent = await this.loadAgent(agentId);
    return agent?.isActive === true;
  }

  /**
   * connector key + agentBotId → 鉴权上下文（relay 转发 / connector 直连两条路径共用）。
   * connector key 解析出员工，agentBotId 定位 bot 并校验 ownership + active。
   * @param connectorKey - Bearer 里的 connector key（`sk-connector-*`）。
   * @param agentBotId - bot 标识（relay 来自 header，connector 直连来自 URL 路径）。
   * @param mode - 鉴权来源：relay 转发或 connector 直连（无 relay、无 botSessionAuth）。
   */
  async resolveConnectorBotAuth(
    connectorKey: string,
    agentBotId: string,
    mode: 'relayed' | 'connector-bot',
  ): Promise<McpAuthContext> {
    const identity = connectorKey ? await this.connectorClientService.resolveClientByKey(connectorKey) : null;
    if (!identity) {
      throw new UnauthorizedException('Invalid connector key');
    }
    const agentId = await this.seatClaimService.resolveAgentIdByIdentifier(agentBotId);
    const ownedBotIds = await this.seatClaimService.listEmployeeBotIds(identity.employeeId);
    if (!agentId || !ownedBotIds.includes(agentId)) {
      throw new ForbiddenException(`Employee '${identity.employeeId}' does not own bot '${agentBotId}'`);
    }
    const active = await this.isActiveAgent(agentId);
    if (!active) {
      throw new UnauthorizedException('Agent not found or inactive');
    }
    return { mode, agentId, employeeId: identity.employeeId, connectorClientId: identity.clientId };
  }

  /**
   * 注册一条 SSE 连接（`GET /api/v1/mcp`，REQ-0253）：
   * 写 SSE 响应头 → 加入连接表 → 立即发一次 `tools/list_changed` → 启动心跳 → close 时清理。
   * 该方法保持连接不关闭，由 `res.on('close')` 释放。
   */
  registerSseConnection(auth: McpAuthContext, res: Response): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();

    let connections = this.sseConnections.get(auth.agentId);
    if (!connections) {
      connections = new Set<Response>();
      this.sseConnections.set(auth.agentId, connections);
    }
    connections.add(res);

    // 连接建立时立即广播一次（覆盖 seagull 重启后客户端重连 SSE 的场景）。
    this.sendToolsListChanged(res);

    const heartbeat = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) {
        res.write(': ping\n\n');
      }
    }, SSE_HEARTBEAT_INTERVAL_MS);

    res.on('close', () => {
      clearInterval(heartbeat);
      connections.delete(res);
      if (connections.size === 0) {
        this.sseConnections.delete(auth.agentId);
      }
    });
  }

  /**
   * 向已连接的 SSE 客户端广播 `notifications/tools/list_changed`。
   * 不传 `agentId` 广播所有连接；传则仅广播该 agent 的连接。
   */
  notifyToolsChanged(agentId?: string): void {
    const agentIds = agentId ? [agentId] : [...this.sseConnections.keys()];
    for (const id of agentIds) {
      const connections = this.sseConnections.get(id);
      if (!connections) continue;
      for (const res of connections) {
        this.sendToolsListChanged(res);
      }
    }
  }

  /** 向单条连接写一帧 `notifications/tools/list_changed`。 */
  private sendToolsListChanged(res: Response): void {
    if (res.writableEnded || res.destroyed) return;
    res.write('event: notifications/tools/list_changed\ndata: {}\n\n');
  }

  /** 重算全局工具投影指纹并比对，变化时广播（REQ-0253 主动 poll）。 */
  private async pollFingerprint(): Promise<void> {
    try {
      const fingerprint = await this.computeGlobalFingerprint();
      if (this.lastFingerprint !== undefined && fingerprint !== this.lastFingerprint) {
        this.notifyToolsChanged();
      }
      this.lastFingerprint = fingerprint;
    } catch (error) {
      this.logger.warn(`MCP 工具投影指纹 poll 失败: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * 全局工具投影指纹：`builtinForAllBots` 工具集 → `toMcpTool` 投影 → 按 `name` 排序 → SHA-256。
   * 用 `builtinForAllBots` 集合做代表，因为投影层代码变化是全局注入、影响所有工具。
   */
  private async computeGlobalFingerprint(): Promise<string> {
    const ids = await this.toolRegistryService.getBuiltinForAllBotsToolIds();
    const tools = await this.toolRegistryService.getToolsByIds([...ids]);
    const projection = tools
      .map((tool) => this.toolRegistryService.toMcpTool(tool))
      .sort((a, b) => a.name.localeCompare(b.name));
    return createHash('sha256').update(JSON.stringify(projection)).digest('hex');
  }

  private resolveCallTarget(
    auth: McpAuthContext,
    args: unknown,
  ): { agentId: string; parameters: unknown; executionAuth: McpExecutionAuth } {
    return {
      agentId: auth.agentId,
      parameters: this.stripBotSessionAuth(args),
      executionAuth: auth.mode === 'agent-api-key'
        ? { mode: 'agent-api-key', keyId: auth.keyId }
        : { mode: 'relayed', employeeId: auth.employeeId, connectorClientId: auth.connectorClientId },
    };
  }

  /** 剥离约定参数 `botSessionAuth`（仅 MCP 层识别，不进工具 schema/实现）。 */
  private stripBotSessionAuth(args: unknown): unknown {
    if (typeof args !== 'object' || args === null || Array.isArray(args)) return args;
    const record: Record<string, unknown> = { ...(args as Record<string, unknown>) };
    delete record.botSessionAuth;
    return record;
  }

  /** 汇总鉴权上下文下的工具 id 集合（已并入 DB 全员内置工具 builtinForAllBots）。 */
  private async resolveToolIds(auth: McpAuthContext): Promise<Set<string>> {
    const ids = new Set<string>(await this.toolRegistryService.getBuiltinForAllBotsToolIds());
    const agent = await this.loadAgent(auth.agentId);
    if (!agent || agent.isActive !== true) {
      throw new Error('Agent not found or inactive');
    }
    for (const id of agent.tools || []) {
      const normalized = String(id || '').trim();
      if (normalized) ids.add(normalized);
    }
    return ids;
  }

  private async loadAgent(agentId: string): Promise<{ id?: string; isActive?: boolean; tools?: string[] } | null> {
    const lookup: Record<string, unknown> = { id: agentId };
    if (Types.ObjectId.isValid(agentId)) {
      lookup.$or = [{ id: agentId }, { _id: new Types.ObjectId(agentId) }];
      delete lookup.id;
    }
    return this.agentModel
      .findOne(lookup)
      .select({ id: 1, tools: 1, isActive: 1 })
      .lean()
      .exec();
  }

  private toPlain(value: unknown): Record<string, unknown> | undefined {
    const doc = value as { toObject?: () => Record<string, unknown> } | null | undefined;
    if (doc && typeof doc.toObject === 'function') return doc.toObject();
    return value as Record<string, unknown> | undefined;
  }
}
