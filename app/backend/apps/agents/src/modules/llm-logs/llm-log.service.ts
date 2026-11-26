import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LlmLog, LlmLogDocument } from '../../schemas/llm-log.schema';
import { Agent, AgentDocument } from '../../schemas/agent.schema';
import { ConnectorClient, ConnectorClientDocument } from '../../schemas/connector-client.schema';
import { Employee, EmployeeDocument } from '../../../../../src/shared/schemas/employee.schema';

/** 一条 LLM 转发日志的落库输入（字段对齐 Rock `RelayForwardLog` + Seagull 业务字段）。 */
export interface LlmLogRecordInput {
  startedAt?: string;
  durationMs?: number;
  agentId?: string;
  agentBotId?: string;
  botName?: string;
  employeeId?: string;
  connectorClientId?: string;
  relayed: boolean;
  wireProtocol?: 'chat-completions' | 'openai-responses' | 'anthropic-messages';
  pathSuffix?: string;
  rockSessionId?: string;
  toolSessionId?: string;
  requestModel?: string;
  mappedModel?: string;
  boundModel?: string;
  status?: number;
  success: boolean;
  error?: string;
  tokens?: {
    input?: number;
    output?: number;
    reasoning?: number;
    cacheRead?: number;
    cacheWrite?: number;
    total?: number;
  };
  cost?: number;
  routingReason?: string;
  memoryDegraded?: boolean;
}

export interface QueryLlmLogsParams {
  from?: string;
  to?: string;
  agentBotId?: string;
  botKeyword?: string;
  employeeId?: string;
  connectorClientId?: string;
  relayed?: string;
  wireProtocol?: string;
  model?: string;
  sessionId?: string;
  status?: string;
  success?: string;
  sort?: string;
  page?: string;
  pageSize?: string;
}

@Injectable()
export class LlmLogService {
  private readonly logger = new Logger(LlmLogService.name);

  constructor(
    @InjectModel(LlmLog.name) private readonly llmLogModel: Model<LlmLogDocument>,
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
    @InjectModel(ConnectorClient.name) private readonly connectorClientModel: Model<ConnectorClientDocument>,
    @InjectModel(Employee.name) private readonly employeeModel: Model<EmployeeDocument>,
  ) {}

  /** 落一条转发日志（best-effort：失败仅 warn，永不向调用方抛错）。 */
  async record(input: LlmLogRecordInput): Promise<void> {
    try {
      await this.llmLogModel.create({
        startedAt: input.startedAt === undefined ? undefined : new Date(input.startedAt),
        durationMs: Number.isFinite(input.durationMs) ? input.durationMs : undefined,
        agentId: input.agentId,
        agentBotId: input.agentBotId,
        botName: input.botName,
        employeeId: input.employeeId,
        connectorClientId: input.connectorClientId,
        relayed: input.relayed === true,
        wireProtocol: input.wireProtocol,
        pathSuffix: input.pathSuffix,
        rockSessionId: input.rockSessionId,
        toolSessionId: input.toolSessionId,
        requestModel: input.requestModel,
        mappedModel: input.mappedModel,
        boundModel: input.boundModel,
        status: Number.isFinite(input.status) ? input.status : undefined,
        success: input.success === true,
        error: input.error,
        tokens: input.tokens,
        cost: Number.isFinite(input.cost) ? input.cost : undefined,
        routingReason: input.routingReason,
        memoryDegraded: input.memoryDegraded,
        timestamp: new Date(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error || 'unknown');
      this.logger.warn(`Failed to record llm log: ${message}`);
    }
  }

  /** 全局检索 LLM 转发日志（筛选 + 分页，`timestamp` 倒序）。 */
  async query(params: QueryLlmLogsParams) {
    const from = this.parseDate(params.from);
    const to = this.parseDate(params.to);
    const page = Math.max(1, Math.min(Number(params.page || 1), 10000));
    const pageSize = Math.max(1, Math.min(Number(params.pageSize || 20), 200));
    if (from && to && from.getTime() > to.getTime()) {
      return {
        total: 0,
        page,
        pageSize,
        totalPages: 0,
        logs: [],
        fetchedAt: new Date().toISOString(),
      };
    }

    const skip = (page - 1) * pageSize;

    const filter: Record<string, any> = {};
    if (this.readString(params.agentBotId)) {
      filter.agentBotId = this.readString(params.agentBotId);
    }
    const botKeyword = this.readString(params.botKeyword);
    if (botKeyword) {
      const escaped = this.escapeRegex(botKeyword);
      filter.$or = [
        { botName: { $regex: escaped, $options: 'i' } },
        { agentBotId: { $regex: escaped, $options: 'i' } },
      ];
    }
    if (this.readString(params.employeeId)) {
      filter.employeeId = this.readString(params.employeeId);
    }
    if (this.readString(params.connectorClientId)) {
      filter.connectorClientId = this.readString(params.connectorClientId);
    }
    const relayed = this.parseBoolean(params.relayed);
    if (typeof relayed === 'boolean') {
      filter.relayed = relayed;
    }
    if (this.readString(params.wireProtocol)) {
      filter.wireProtocol = this.readString(params.wireProtocol);
    }
    const model = this.readString(params.model);
    if (model) {
      const escaped = this.escapeRegex(model);
      filter.$or = [
        ...(filter.$or ?? []),
        { requestModel: { $regex: escaped, $options: 'i' } },
        { mappedModel: { $regex: escaped, $options: 'i' } },
        { boundModel: { $regex: escaped, $options: 'i' } },
      ];
    }
    const sessionId = this.readString(params.sessionId);
    if (sessionId) {
      filter.$or = [
        ...(filter.$or ?? []),
        { rockSessionId: sessionId },
        { toolSessionId: sessionId },
      ];
    }
    const statusCode = Number(params.status);
    if (Number.isFinite(statusCode) && statusCode >= 100 && statusCode <= 599) {
      filter.status = statusCode;
    }
    const success = this.parseBoolean(params.success);
    if (typeof success === 'boolean') {
      filter.success = success;
    }

    if (from || to) {
      filter.timestamp = {};
      if (from) filter.timestamp.$gte = from;
      if (to) filter.timestamp.$lte = to;
    }

    const sortSpec = this.parseSort(params.sort);
    const [total, rawLogs] = await Promise.all([
      this.llmLogModel.countDocuments(filter).exec(),
      this.llmLogModel.find(filter).sort(sortSpec).skip(skip).limit(pageSize).lean().exec(),
    ]);

    const logs = await this.enrichLogs(rawLogs);

    return {
      total,
      page,
      pageSize,
      totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
      logs,
      fetchedAt: new Date().toISOString(),
    };
  }

  /** 解析排序参数：`<field>:<order>`，field ∈ { timestamp, durationMs, cost, tokens.total }，order ∈ { asc, desc }。 */
  private parseSort(sort?: string): Record<string, 1 | -1> {
    const raw = String(sort || '').trim();
    if (!raw) return { timestamp: -1 };

    const [fieldRaw, orderRaw] = raw.split(':').map((s) => s.trim());
    const fieldMap: Record<string, string> = {
      timestamp: 'timestamp',
      time: 'timestamp',
      durationMs: 'durationMs',
      duration: 'durationMs',
      cost: 'cost',
      tokens: 'tokens.total',
      'tokens.total': 'tokens.total',
    };
    const field = fieldMap[fieldRaw];
    if (!field) return { timestamp: -1 };
    return { [field]: orderRaw === 'asc' ? 1 : -1 };
  }

  /** 为日志批量回填可读 name（员工 / Rock / bot），缺失回退 id，避免 N+1。 */
  private async enrichLogs(logs: any[]): Promise<any[]> {
    if (logs.length === 0) return [];

    const employeeIds = [...new Set(logs.map((l) => l.employeeId).filter(Boolean))] as string[];
    const connectorIds = [...new Set(logs.map((l) => l.connectorClientId).filter(Boolean))] as string[];
    const agentIds = [...new Set(logs.map((l) => l.agentBotId || l.agentId).filter(Boolean))] as string[];

    const [employeeNameById, connectorNameById, agentNameById] = await Promise.all([
      this.employeeNameByEmployeeId(employeeIds),
      this.connectorNameByClientId(connectorIds),
      this.agentNameByAgentId(agentIds),
    ]);

    return logs.map((log) => ({
      ...log,
      employeeName: log.employeeId ? employeeNameById.get(log.employeeId) : undefined,
      connectorName: log.connectorClientId ? connectorNameById.get(log.connectorClientId) : undefined,
      botName: log.botName ?? (log.agentBotId ? agentNameById.get(log.agentBotId) : undefined) ?? (log.agentId ? agentNameById.get(log.agentId) : undefined),
    }));
  }

  /** employeeId → 姓名（缺失回退 id）。 */
  private async employeeNameByEmployeeId(employeeIds: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (employeeIds.length === 0) return map;
    const docs = await this.employeeModel.find({ id: { $in: employeeIds } }).lean().exec();
    for (const doc of docs) map.set(doc.id, doc.name ?? doc.id);
    return map;
  }

  /** connectorClientId → connector name（缺失回退 id）。 */
  private async connectorNameByClientId(clientIds: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (clientIds.length === 0) return map;
    const docs = await this.connectorClientModel.find({ clientId: { $in: clientIds } }).lean().exec();
    for (const doc of docs) map.set(doc.clientId, doc.name ?? doc.clientId);
    return map;
  }

  /** agentId → agent name（缺失回退 id）。 */
  private async agentNameByAgentId(agentIds: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (agentIds.length === 0) return map;
    const docs = await this.agentModel.find({ id: { $in: agentIds } }).lean().exec();
    for (const doc of docs) {
      const id = doc.id || String(doc._id || '');
      if (id) map.set(id, doc.name ?? id);
    }
    return map;
  }

  private readString(value: string | undefined): string | undefined {
    if (typeof value !== 'string') return undefined;
    const normalized = value.trim();
    return normalized ? normalized : undefined;
  }

  private parseBoolean(value?: string): boolean | undefined {
    if (typeof value !== 'string') return undefined;
    const normalized = value.trim().toLowerCase();
    if (!normalized) return undefined;
    if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
    if (['false', '0', 'no', 'off'].includes(normalized)) return false;
    return undefined;
  }

  private parseDate(value?: string): Date | undefined {
    if (!value) return undefined;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return undefined;
    return parsed;
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
