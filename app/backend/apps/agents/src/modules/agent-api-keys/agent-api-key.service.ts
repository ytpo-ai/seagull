import { Injectable, Logger, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createHash, randomBytes } from 'crypto';
import { AgentApiKey, AgentApiKeyDocument } from '../../schemas/agent-api-key.schema';
import { Agent, AgentDocument } from '../../schemas/agent.schema';
import { EncryptionUtil } from '../../../../../src/shared/utils/encryption.util';

/** Agent API Key 前缀标识（与 Project API Key 的 sk-proj- 分层） */
const AGENT_API_KEY_PREFIX = 'sk-agent-';

/** 独立加密密钥盐（REQ-0166 风险缓解：与 Provider API Key 的 salt 分离）。 */
const AGENT_KEY_SALT = 'ai-agent-team-agent-key-salt';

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
   * 生成新的 Agent API Key（明文仅返回一次，存储为 AES-256-GCM 密文 + 查表指纹）。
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
      keyFingerprint: this.fingerprintKey(rawKey),
      keyCiphertext: this.encryptKey(rawKey),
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
   * 鉴权：rawKey → agentId（REQ-005 Proxy 第 1 步复用；REQ-0166 按查表指纹匹配）。
   * 返回 null 表示无效/已失效/已过期。
   */
  async resolveAgentByKey(rawKey: string): Promise<{ agentId: string; keyId: string } | null> {
    const key = String(rawKey || '').trim();
    if (!key) return null;

    const doc = await this.agentApiKeyModel
      .findOne({ keyFingerprint: this.fingerprintKey(key), isActive: true })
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
   * 恢复 agent 指定 key 的明文（REQ-0166）。
   * 仅供受信内部服务（runtime 走 HTTP 网关时出示）调用，返回明文并记录审计日志。
   * 存量 sha256 旧 key 无 keyCiphertext，返回 null（需重签）。
   */
  async getKeyPlaintext(agentId: string, keyId: string): Promise<string | null> {
    const doc = await this.findOwnedKey(agentId, keyId);
    if (!doc.keyCiphertext) {
      this.logger.warn(
        `[agent_key_plaintext_missing] agentId=${agentId} keyId=${keyId} - legacy sha256 key without ciphertext`,
      );
      return null;
    }

    let plaintext: string;
    try {
      plaintext = this.decryptKey(doc.keyCiphertext);
    } catch (error) {
      this.logger.error(
        `[agent_key_plaintext_decrypt_failed] agentId=${agentId} keyId=${keyId} error=${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );
      throw new ForbiddenException('Agent API Key 明文解密失败');
    }

    this.logger.log(`[agent_key_plaintext_accessed] agentId=${agentId} keyId=${keyId}`);
    return plaintext;
  }

  /**
   * 内部 runtime 取可出示的 bot key 明文（REQ-0169）。
   * 优先返回最近的 active + 有密文的 key；若不存在则自动生成一把（runtime 专属），
   * 保证内部 runtime 走 HTTP 网关时始终有 `sk-agent-*` 可用。
   */
  async getRuntimeKeyPlaintext(
    agentId: string,
    fallbackName = 'runtime-internal',
  ): Promise<{ keyId: string; plaintext: string } | null> {
    const doc = await this.agentApiKeyModel
      .findOne({
        agentId,
        isActive: true,
        keyCiphertext: { $exists: true, $nin: [null, ''] },
      })
      .sort({ createdAt: -1 })
      .exec();

    if (doc?.keyCiphertext) {
      try {
        return { keyId: doc._id.toString(), plaintext: this.decryptKey(doc.keyCiphertext) };
      } catch (error) {
        this.logger.error(
          `[runtime_key_decrypt_failed] agentId=${agentId} keyId=${doc._id} error=${
            error instanceof Error ? error.message : 'unknown'
          }`,
        );
        return null;
      }
    }

    // 无可用 key → 自动生成（仅 runtime 使用，明文不对外展示）。
    const generated = await this.generate(agentId, { name: fallbackName });
    return { keyId: generated.keyId, plaintext: generated.key };
  }

  /**
   * 用户侧「复制 Key」：返回该 Bot 最新 active 且有密文的 key 明文；
   * 若不存在则自动生成一把（name=default），供管理后台复制使用。
   * 解密访问写审计日志（REQ-0166 口径：受控 + 审计）。
   */
  async getOrCreatePrimaryKeyPlaintext(
    agentId: string,
  ): Promise<{ keyId: string; name: string; keyPrefix: string; key: string }> {
    const doc = await this.agentApiKeyModel
      .findOne({
        agentId,
        isActive: true,
        keyCiphertext: { $exists: true, $nin: [null, ''] },
      })
      .sort({ createdAt: -1 })
      .exec();

    if (doc?.keyCiphertext) {
      let plaintext: string;
      try {
        plaintext = this.decryptKey(doc.keyCiphertext);
      } catch (error) {
        this.logger.error(
          `[agent_key_plaintext_decrypt_failed] agentId=${agentId} keyId=${doc._id} error=${
            error instanceof Error ? error.message : 'unknown'
          }`,
        );
        throw new ForbiddenException('Agent API Key 明文解密失败');
      }

      this.logger.log(`[agent_key_plaintext_accessed] agentId=${agentId} keyId=${doc._id}`);
      return {
        keyId: doc._id.toString(),
        name: doc.name,
        keyPrefix: doc.keyPrefix,
        key: plaintext,
      };
    }

    // 无可用 key → 自动生成（用户点击「复制 Key」时兜底）。
    const generated = await this.generate(agentId, { name: 'default' });
    return {
      keyId: generated.keyId,
      name: generated.name,
      keyPrefix: generated.keyPrefix,
      key: generated.key,
    };
  }

  /**
   * 列出 agent 的 API Key（脱敏：不含密文/指纹/明文）。
   */
  async list(agentId: string): Promise<Array<Record<string, unknown>>> {
    const docs = await this.agentApiKeyModel
      .find({ agentId })
      .select({ keyCiphertext: 0, keyFingerprint: 0 })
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
      keyFingerprint: this.fingerprintKey(rawKey),
      keyCiphertext: this.encryptKey(rawKey),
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

  /** 确定性查表指纹（sha256，AES-GCM 随机 IV 不可比，鉴权须用确定性指纹）。 */
  private fingerprintKey(rawKey: string): string {
    return createHash('sha256').update(rawKey).digest('hex');
  }

  private encryptKey(rawKey: string): string {
    return EncryptionUtil.encryptWithSecret(rawKey, this.getAgentKeySecret(), AGENT_KEY_SALT);
  }

  private decryptKey(ciphertext: string): string {
    return EncryptionUtil.decryptWithSecret(ciphertext, this.getAgentKeySecret(), AGENT_KEY_SALT).trim();
  }

  /**
   * agent key 独立加密密钥原料：`AGENT_KEY_ENCRYPTION_KEY`，缺省回退 `ENCRYPTION_KEY`。
   * 与 Provider API Key（只用 ENCRYPTION_KEY + 默认 salt）隔离。
   */
  private getAgentKeySecret(): string {
    return String(process.env.AGENT_KEY_ENCRYPTION_KEY || process.env.ENCRYPTION_KEY || '').trim();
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
