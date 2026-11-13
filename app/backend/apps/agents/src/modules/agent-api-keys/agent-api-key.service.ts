import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createHash, randomBytes } from 'crypto';
import { AgentApiKey, AgentApiKeyDocument } from '../../schemas/agent-api-key.schema';
import { Agent, AgentDocument } from '../../schemas/agent.schema';

/** Agent API Key 前缀标识（与 Project API Key 的 sk-proj- 分层） */
const AGENT_API_KEY_PREFIX = 'sk-agent-';

export interface GeneratedAgentApiKey {
  keyId: string;
  agentId: string;
  name: string;
  keyPrefix: string;
  /** 明文 key，仅本次返回 */
  key: string;
  expiresAt?: Date;
  createdAt: Date;
}

@Injectable()
export class AgentApiKeyService {
  private readonly logger = new Logger(AgentApiKeyService.name);

  constructor(
    @InjectModel(AgentApiKey.name) private readonly agentApiKeyModel: Model<AgentApiKeyDocument>,
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
  ) {}

  /**
   * 生成新的 Agent API Key（明文仅返回一次）。
   */
  async generate(
    agentId: string,
    input: { name?: string; expiresAt?: string },
  ): Promise<GeneratedAgentApiKey> {
    await this.assertAgentExists(agentId);

    const rawKey = this.buildRawKey();
    const expiresAt = this.parseExpiresAt(input.expiresAt);
    const doc = await this.agentApiKeyModel.create({
      agentId,
      keyHash: this.hashKey(rawKey),
      keyPrefix: this.buildKeyPrefix(rawKey),
      name: (input.name || 'default').trim() || 'default',
      isActive: true,
      expiresAt,
    });

    return {
      keyId: doc._id.toString(),
      agentId,
      name: doc.name,
      keyPrefix: doc.keyPrefix,
      key: rawKey,
      expiresAt: doc.expiresAt,
      createdAt: doc.createdAt!,
    };
  }

  /**
   * 鉴权：rawKey → agentId（REQ-005 Proxy 第 1 步复用）。
   * 返回 null 表示无效/已失效/已过期。
   */
  async resolveAgentByKey(rawKey: string): Promise<{ agentId: string; keyId: string } | null> {
    const key = String(rawKey || '').trim();
    if (!key) return null;

    const doc = await this.agentApiKeyModel
      .findOne({ keyHash: this.hashKey(key), isActive: true })
      .exec();
    if (!doc) return null;

    if (doc.expiresAt && doc.expiresAt.getTime() <= Date.now()) {
      this.logger.warn(`Agent API Key expired: keyId=${doc._id} agentId=${doc.agentId}`);
      return null;
    }

    // 更新最后使用时间（异步，不阻塞鉴权）
    this.agentApiKeyModel
      .updateOne({ _id: doc._id }, { lastUsedAt: new Date() })
      .exec()
      .catch((err) => this.logger.warn(`Failed to update Agent API Key usage time: ${err.message}`));

    return { agentId: doc.agentId, keyId: doc._id.toString() };
  }

  /**
   * 列出 agent 的 API Key（脱敏：不含 hash/明文）。
   */
  async list(agentId: string): Promise<Array<Record<string, unknown>>> {
    const docs = await this.agentApiKeyModel
      .find({ agentId })
      .select({ keyHash: 0 })
      .sort({ createdAt: -1 })
      .lean()
      .exec();

    return docs.map((doc) => ({
      keyId: String(doc._id),
      agentId: doc.agentId,
      name: doc.name,
      keyPrefix: doc.keyPrefix,
      isActive: doc.isActive,
      expiresAt: doc.expiresAt,
      lastUsedAt: doc.lastUsedAt,
      rotatedFromKeyId: doc.rotatedFromKeyId,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    }));
  }

  /**
   * 失效（revoke）指定 key。
   */
  async revoke(agentId: string, keyId: string): Promise<void> {
    const doc = await this.findOwnedKey(agentId, keyId);
    doc.isActive = false;
    await doc.save();
  }

  /**
   * 轮换：旧 key 失效 + 生成新 key（记录 rotatedFromKeyId）。
   */
  async rotate(
    agentId: string,
    keyId: string,
    input: { name?: string; expiresAt?: string } = {},
  ): Promise<GeneratedAgentApiKey> {
    const oldDoc = await this.findOwnedKey(agentId, keyId);
    const oldKeyId = oldDoc._id.toString();
    oldDoc.isActive = false;
    await oldDoc.save();

    const rawKey = this.buildRawKey();
    const expiresAt = this.parseExpiresAt(input.expiresAt);
    const doc = await this.agentApiKeyModel.create({
      agentId,
      keyHash: this.hashKey(rawKey),
      keyPrefix: this.buildKeyPrefix(rawKey),
      name: (input.name || oldDoc.name || 'default').trim() || 'default',
      isActive: true,
      expiresAt,
      rotatedFromKeyId: oldKeyId,
    });

    this.logger.log(`Agent API Key rotated: agentId=${agentId} oldKeyId=${oldKeyId} newKeyId=${doc._id}`);

    return {
      keyId: doc._id.toString(),
      agentId,
      name: doc.name,
      keyPrefix: doc.keyPrefix,
      key: rawKey,
      expiresAt: doc.expiresAt,
      createdAt: doc.createdAt!,
    };
  }

  // ---- private helpers ----

  private async assertAgentExists(agentId: string): Promise<void> {
    const agent = await this.agentModel
      .findOne({ $or: [{ _id: agentId }, { id: agentId }] })
      .select({ _id: 1 })
      .lean()
      .exec();
    if (!agent) {
      throw new NotFoundException(`Agent not found: ${agentId}`);
    }
  }

  private async findOwnedKey(agentId: string, keyId: string): Promise<AgentApiKeyDocument> {
    const doc = await this.agentApiKeyModel.findById(keyId).exec();
    if (!doc || doc.agentId !== agentId) {
      throw new NotFoundException(`Agent API Key not found: ${keyId}`);
    }
    return doc;
  }

  private buildRawKey(): string {
    return `${AGENT_API_KEY_PREFIX}${randomBytes(24).toString('hex')}`;
  }

  private hashKey(rawKey: string): string {
    return createHash('sha256').update(rawKey).digest('hex');
  }

  private buildKeyPrefix(rawKey: string): string {
    const body = rawKey.slice(AGENT_API_KEY_PREFIX.length);
    return `${AGENT_API_KEY_PREFIX}${body.slice(0, 8)}`;
  }

  private parseExpiresAt(value?: string): Date | undefined {
    if (!value) return undefined;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException('expiresAt must be a valid ISO 8601 datetime');
    }
    return parsed;
  }
}
