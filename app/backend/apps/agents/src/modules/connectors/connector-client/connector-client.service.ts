import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createHash, randomBytes } from 'crypto';
import { ConnectorClient, ConnectorClientDocument } from '../../../schemas/connector-client.schema';
import { InternalApiClient } from '../../tools/internal-api-client.service';

/** Rock 客户端 key 前缀（与 agent 级 sk-agent-、project 级 sk-proj- 分层）。 */
const CONNECTOR_CLIENT_KEY_PREFIX = 'sk-connector-';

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
  createdAt?: Date;
}

/**
 * Rock 客户端身份服务（REQ-003 鉴权扩展，员工级）。
 * - Rock 实例以 clientId 标识，绑定一个员工 employeeId。
 * - 事件/LLM 链路上用 client key 解析出「员工级」身份，与 agent key（解析 agentId）区分。
 */
@Injectable()
export class ConnectorClientService {
  private readonly logger = new Logger(ConnectorClientService.name);

  constructor(
    @InjectModel(ConnectorClient.name)
    private readonly connectorClientModel: Model<ConnectorClientDocument>,
    private readonly internalApiClient: InternalApiClient,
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

  private toInfo(doc: ConnectorClientDocument | (ConnectorClient & { _id?: unknown })): ConnectorClientInfo {
    return {
      clientId: doc.clientId,
      employeeId: doc.employeeId,
      name: doc.name,
      keyPrefix: doc.keyPrefix,
      isActive: doc.isActive,
      lastSeenAt: doc.lastSeenAt,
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
