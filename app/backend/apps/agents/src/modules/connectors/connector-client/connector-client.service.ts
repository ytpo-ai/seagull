import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createHash, randomBytes } from 'crypto';
import { ConnectorClient, ConnectorClientDocument } from '../../../schemas/connector-client.schema';
import { ConnectorClientToolStatus, ConnectorClientToolStatusDocument } from '../../../schemas/connector-client-tool-status.schema';
import { ConnectorSession, ConnectorSessionDocument } from '../../../schemas/connector-session.schema';
import { Employee, EmployeeDocument } from '../../../../../../src/shared/schemas/employee.schema';
import { Agent, AgentDocument } from '../../../schemas/agent.schema';
import { InternalApiClient } from '../../tools/internal-api-client.service';

/** Rock 客户端 key 前缀（与 agent 级 sk-agent-、project 级 sk-proj- 分层）。 */
const CONNECTOR_CLIENT_KEY_PREFIX = 'sk-connector-';

/** 在线判定窗口：最近心跳距 now 超过该值视为离线（默认 90s）。 */
const ONLINE_WINDOW_MS = Number(process.env.ROCK_ONLINE_WINDOW_MS || 90_000);

export interface RegisteredConnectorClient {
  clientId: string;
  employeeId: string;
  name: string;
  keyPrefix: string;
  /** 明文 key，仅本次返回。 */
  key: string;
  createdAt: Date;
}

/** 列表用脱敏信息：不含明文 key / keyHash。 */
export interface ConnectorClientInfo {
  clientId: string;
  employeeId: string;
  name: string;
  keyPrefix: string;
  isActive: boolean;
  lastSeenAt?: Date;
  ipAddress?: string;
  lastHeartbeatAt?: Date;
  createdAt?: Date;
}

/** Rock 管理列表查询参数（online/executing 为派生态，服务端内存过滤）。 */
export interface RockListQuery {
  page?: number;
  pageSize?: number;
  q?: string;
  online?: string;
  executing?: string;
  employeeId?: string;
  sort?: string;
}

/** Rock 管理列表行（管理员视图）。 */
export interface RockInfo extends ConnectorClientInfo {
  employeeName: string;
  online: boolean;
  executingTaskCount: number;
}

/** 详情抽屉中的执行中任务。 */
export interface ExecutingTask {
  sessionId: string;
  taskId?: string;
  agentBotId: string;
  agentBotName: string;
  startedAt?: Date;
}

/** 带执行中任务明细的详情。 */
export interface RockDetail extends RockInfo {
  executingTasks: ExecutingTask[];
}

/** Rock 上报的一条外部工具服务状态行（`POST /v1/connectors/tool-status`）。 */
export interface ToolStatusRow {
  id: string;
  running: boolean;
  version?: string;
  lastCheckedAt?: string;
}

/** 脱敏 / lean 结果兼容的客户端类型。 */
type ConnectorClientPlain = ConnectorClient & { _id?: unknown };

/**
 * Rock 客户端身份服务（REQ-003 鉴权扩展，员工级）。
 * - Rock 实例以 clientId 标识，绑定一个员工 employeeId。
 * - 事件/LLM 链路上用 client key 解析出「员工级」身份，与 agent key（解析 agentId）区分。
 * - REQ-0078/0079：心跳（lastHeartbeatAt/ipAddress）与 Rock 管理列表聚合（在线/执行中）。
 */
@Injectable()
export class ConnectorClientService {
  private readonly logger = new Logger(ConnectorClientService.name);

  constructor(
    @InjectModel(ConnectorClient.name)
    private readonly connectorClientModel: Model<ConnectorClientDocument>,
    private readonly internalApiClient: InternalApiClient,
    @InjectModel(ConnectorSession.name)
    private readonly connectorSessionModel: Model<ConnectorSessionDocument>,
    @InjectModel(ConnectorClientToolStatus.name)
    private readonly connectorClientToolStatusModel: Model<ConnectorClientToolStatusDocument>,
    @InjectModel(Employee.name)
    private readonly employeeModel: Model<EmployeeDocument>,
    @InjectModel(Agent.name)
    private readonly agentModel: Model<AgentDocument>,
  ) {}

  /** 注册一个 Rock 客户端（员工级），生成 clientId + 明文 key（仅返回一次）。 */
  async register(employeeId: string, name: string): Promise<RegisteredConnectorClient> {
    const rawKey = this.buildRawKey();
    const doc = await this.connectorClientModel.create({
      clientId: randomBytes(12).toString('hex'),
      employeeId,
      keyHash: this.hashKey(rawKey),
      keyPrefix: this.buildKeyPrefix(rawKey),
      name: (name || 'rock-client').trim() || 'rock-client',
      isActive: true,
    });

    this.logger.log(`Connector client registered: clientId=${doc.clientId} employee=${employeeId}`);

    // REQ-012：加 connector key 后触发 onboarding → in-progress（best-effort，不阻断注册）。
    await this.internalApiClient.markEmployeeOnboardingInProgress(employeeId).catch((error) => {
      this.logger.warn(`Failed to mark onboarding in-progress for ${employeeId}: ${error instanceof Error ? error.message : 'unknown error'}`);
    });

    return {
      clientId: doc.clientId,
      employeeId: doc.employeeId,
      name: doc.name,
      keyPrefix: doc.keyPrefix,
      key: rawKey,
      createdAt: doc.createdAt!,
    };
  }

  /** 鉴权：rawKey → 员工级身份 { clientId, employeeId }；无效/失效返回 null。 */
  async resolveClientByKey(rawKey: string): Promise<{ clientId: string; employeeId: string } | null> {
    const key = String(rawKey || '').trim();
    if (!key) return null;

    const doc = await this.connectorClientModel
      .findOne({ keyHash: this.hashKey(key), isActive: true })
      .exec();
    if (!doc) return null;

    this.connectorClientModel
      .updateOne({ _id: doc._id }, { lastSeenAt: new Date() })
      .exec()
      .catch((err) => this.logger.warn(`Failed to update client lastSeenAt: ${err.message}`));

    return { clientId: doc.clientId, employeeId: doc.employeeId };
  }

  /** 按 clientId 解析员工身份（供 header 声明的 clientId 兜底校验）。 */
  async resolveByClientId(clientId: string): Promise<{ clientId: string; employeeId: string } | null> {
    const doc = await this.connectorClientModel
      .findOne({ clientId, isActive: true })
      .lean()
      .exec();
    if (!doc) return null;
    return { clientId: doc.clientId, employeeId: doc.employeeId };
  }

  /** REQ-0078：心跳。记录最近心跳时间与来源 IP。 */
  async heartbeat(clientId: string, ipAddress?: string): Promise<void> {
    const update: Record<string, unknown> = { lastHeartbeatAt: new Date() };
    if (ipAddress) update.ipAddress = ipAddress;
    await this.connectorClientModel.updateOne({ clientId }, { $set: update }).exec();
  }

  /** REQ-0141：记录 Rock 客户端最近上报的外部工具服务状态（按 clientId upsert）。 */
  async reportToolStatus(clientId: string, employeeId: string, tools: ToolStatusRow[]): Promise<void> {
    const rows = tools
      .filter((tool) => typeof tool?.id === 'string' && tool.id.length > 0 && typeof tool.running === 'boolean')
      .map((tool) => ({
        id: tool.id,
        running: tool.running,
        ...(typeof tool.version === 'string' && tool.version.length > 0 ? { version: tool.version } : {}),
        ...(typeof tool.lastCheckedAt === 'string' ? { lastCheckedAt: tool.lastCheckedAt } : {}),
      }));
    await this.connectorClientToolStatusModel.updateOne(
      { clientId },
      {
        $set: { employeeId, tools: rows, updatedAt: new Date() },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true },
    ).exec();
  }

  /** REQ-0079：Rock 管理列表（所有成员可见）。仅展示已 onboarded（至少发过一次心跳）的 Rock；派生字段 online/executingTaskCount 在内存过滤。 */
  async listAll(query: RockListQuery): Promise<{ items: RockInfo[]; total: number; page: number; pageSize: number }> {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.max(1, Math.min(100, Number(query.pageSize) || 20));

    // 只展示绑定过 Rock（发过心跳）的客户端；仅创建未绑定的 key 不展示。
    const filter: Record<string, unknown> = {
      lastHeartbeatAt: { $exists: true, $ne: null },
    };
    if (query.employeeId) filter.employeeId = String(query.employeeId).trim();
    const q = String(query.q || '').trim();
    if (q) {
      filter.$or = [
        { name: { $regex: q, $options: 'i' } },
        { ipAddress: { $regex: q, $options: 'i' } },
      ];
    }

    const docs = await this.connectorClientModel.find(filter).sort({ createdAt: -1 }).lean().exec();

    const clientIds = docs.map((d) => d.clientId);
    const [countByClient, nameByEmployee] = await Promise.all([
      this.activeSessionCountByClient(clientIds),
      this.employeeNameByEmployeeId(docs.map((d) => d.employeeId)),
    ]);

    let items = docs.map((doc) => this.toRockInfo(doc, nameByEmployee.get(doc.employeeId) ?? '', countByClient.get(doc.clientId) ?? 0));

    // 派生态内存过滤
    if (query.online === 'online') items = items.filter((i) => i.online);
    if (query.online === 'offline') items = items.filter((i) => !i.online);
    if (query.executing === 'executing') items = items.filter((i) => i.executingTaskCount > 0);
    if (query.executing === 'idle') items = items.filter((i) => i.executingTaskCount === 0);

    // 排序（默认按创建时间倒序；heartbeat 按最近心跳倒序，从未心跳排最后）
    if (query.sort === 'heartbeat') {
      items.sort((a, b) => (b.lastHeartbeatAt?.getTime() ?? 0) - (a.lastHeartbeatAt?.getTime() ?? 0));
    } else {
      items.sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
    }

    const total = items.length;
    const paged = items.slice((page - 1) * pageSize, page * pageSize);
    return { items: paged, total, page, pageSize };
  }

  /** REQ-0079：Rock 详情（含执行中任务明细）。 */
  async getDetail(clientId: string): Promise<RockDetail> {
    const doc = await this.connectorClientModel.findOne({ clientId }).lean().exec();
    if (!doc) throw new NotFoundException(`Connector client not found: ${clientId}`);

    const [countByClient, nameByEmployee, botNameByAgentId, activeSessions] = await Promise.all([
      this.activeSessionCountByClient([clientId]),
      this.employeeNameByEmployeeId([doc.employeeId]),
      this.agentNameById(),
      this.connectorSessionModel
        .find({ connectorType: 'rock', status: 'active', connectorClientId: clientId })
        .sort({ createdAt: -1 })
        .lean()
        .exec(),
    ]);

    const executingTasks: ExecutingTask[] = activeSessions.map((s) => ({
      sessionId: s.sessionId,
      taskId: s.taskId,
      agentBotId: s.agentId,
      agentBotName: botNameByAgentId.get(s.agentId) ?? s.agentId,
      startedAt: s.createdAt,
    }));

    const info = this.toRockInfo(doc, nameByEmployee.get(doc.employeeId) ?? '', countByClient.get(clientId) ?? 0);
    return { ...info, executingTasks };
  }

  /** 列出某员工的全部客户端（脱敏，不含明文 key / keyHash）。 */
  async listByEmployee(employeeId: string): Promise<ConnectorClientInfo[]> {
    const docs = await this.connectorClientModel
      .find({ employeeId })
      .sort({ createdAt: 1 })
      .lean()
      .exec();
    return docs.map((doc) => this.toInfo(doc));
  }

  /** 吊销指定客户端（仅本人），置 isActive=false。 */
  async revoke(clientId: string, employeeId: string): Promise<ConnectorClientInfo> {
    const doc = await this.connectorClientModel.findOne({ clientId, employeeId }).exec();
    if (!doc) {
      throw new NotFoundException(`Connector client not found: ${clientId}`);
    }
    doc.isActive = false;
    await doc.save();
    this.logger.log(`Connector client revoked: clientId=${clientId} employee=${employeeId}`);
    return this.toInfo(doc);
  }

  // ---- helpers ----

  /** 各客户端 active rock 会话数（按 connectorClientId 分组）。 */
  private async activeSessionCountByClient(clientIds: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (clientIds.length === 0) return map;
    const rows = await this.connectorSessionModel
      .aggregate<{ _id: string; count: number }>([
        { $match: { connectorType: 'rock', status: 'active', connectorClientId: { $in: clientIds } } },
        { $group: { _id: '$connectorClientId', count: { $sum: 1 } } },
      ])
      .exec();
    for (const row of rows) map.set(row._id, row.count);
    return map;
  }

  /** employeeId → 姓名。 */
  private async employeeNameByEmployeeId(employeeIds: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const unique = [...new Set(employeeIds)].filter((id) => id);
    if (unique.length === 0) return map;
    const docs = await this.employeeModel.find({ id: { $in: unique } }).lean().exec();
    for (const doc of docs) map.set(doc.id, doc.name ?? doc.id);
    return map;
  }

  /** agentId → agent name（用于执行中任务的 bot 展示）。 */
  private async agentNameById(): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const docs = await this.agentModel.find({ isActive: { $ne: false } }).lean().exec();
    for (const doc of docs) {
      const id = doc.id || String(doc._id || '');
      if (id) map.set(id, doc.name ?? id);
    }
    return map;
  }

  private toRockInfo(doc: ConnectorClientPlain, employeeName: string, executingTaskCount: number): RockInfo {
    return {
      ...this.toInfo(doc),
      employeeName,
      online: this.isOnline(doc),
      executingTaskCount,
    };
  }

  private isOnline(doc: ConnectorClientPlain): boolean {
    if (!doc.lastHeartbeatAt) return false;
    return Date.now() - new Date(doc.lastHeartbeatAt).getTime() <= ONLINE_WINDOW_MS;
  }

  private toInfo(doc: ConnectorClientDocument | ConnectorClientPlain): ConnectorClientInfo {
    return {
      clientId: doc.clientId,
      employeeId: doc.employeeId,
      name: doc.name,
      keyPrefix: doc.keyPrefix,
      isActive: doc.isActive,
      lastSeenAt: doc.lastSeenAt,
      ipAddress: doc.ipAddress,
      lastHeartbeatAt: doc.lastHeartbeatAt,
      createdAt: doc.createdAt,
    };
  }

  private buildRawKey(): string {
    return `${CONNECTOR_CLIENT_KEY_PREFIX}${randomBytes(24).toString('hex')}`;
  }

  private hashKey(rawKey: string): string {
    return createHash('sha256').update(rawKey).digest('hex');
  }

  private buildKeyPrefix(rawKey: string): string {
    const body = rawKey.slice(CONNECTOR_CLIENT_KEY_PREFIX.length);
    return `${CONNECTOR_CLIENT_KEY_PREFIX}${body.slice(0, 8)}`;
  }
}
