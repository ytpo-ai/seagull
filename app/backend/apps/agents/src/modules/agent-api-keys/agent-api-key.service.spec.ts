import { createHash } from 'crypto';
import { AgentApiKeyService } from './agent-api-key.service';

const AGENT_API_KEY_PREFIX = 'sk-agent-';

describe('AgentApiKeyService', () => {
  beforeAll(() => {
    process.env.ENCRYPTION_KEY = 'test-encryption-key';
  });

  function buildService(overrides: { apiKeyModel?: any; agentModel?: any } = {}) {
    const agentModel = overrides.agentModel || {
      findOne: () => ({ select: () => ({ lean: () => ({ exec: async () => ({ _id: 'agent-1' }) }) }) }),
    };
    const apiKeyModel = overrides.apiKeyModel || {};
    return new AgentApiKeyService(apiKeyModel as any, agentModel as any);
  }

  it('generate: 存储为 AES 密文 + sha256 指纹，明文仅返回一次', async () => {
    let stored: any;
    const apiKeyModel = {
      create: async (doc: any) => {
        stored = doc;
        return { ...doc, _id: { toString: () => 'key-1' }, createdAt: new Date() };
      },
    };
    const service = buildService({ apiKeyModel });
    const result = await service.generate('agent-1', { name: 'prod' });

    expect(result.key).toMatch(new RegExp(`^${AGENT_API_KEY_PREFIX}[0-9a-f]+$`));
    expect(stored.keyFingerprint).toBe(createHash('sha256').update(result.key).digest('hex'));
    expect(typeof stored.keyCiphertext).toBe('string');
    expect(stored.keyCiphertext.length).toBeGreaterThan(0);
    expect(JSON.stringify(stored)).not.toContain(result.key.slice(AGENT_API_KEY_PREFIX.length));
    expect(stored.isActive).toBe(true);
    expect(stored.agentId).toBe('agent-1');
  });

  it('resolveAgentByKey: 有效 key 返回 agentId；无效/失效/过期返回 null', async () => {
    const rawKey = `${AGENT_API_KEY_PREFIX}deadbeef`;
    const keyFingerprint = createHash('sha256').update(rawKey).digest('hex');
    const past = new Date(Date.now() - 1000);

    const makeFindOne = (doc: any) => ({ exec: async () => doc });
    const apiKeyModel = {
      findOne: jest.fn(),
      updateOne: () => ({ exec: async () => ({}) }),
    };

    // 有效
    (apiKeyModel.findOne as jest.Mock).mockReturnValueOnce(
      makeFindOne({ _id: { toString: () => 'k1' }, agentId: 'agent-1', isActive: true }),
    );
    let service = buildService({ apiKeyModel });
    await expect(service.resolveAgentByKey(rawKey)).resolves.toEqual({ agentId: 'agent-1', keyId: 'k1' });

    // 无效（不存在）
    (apiKeyModel.findOne as jest.Mock).mockReturnValueOnce(makeFindOne(null));
    service = buildService({ apiKeyModel });
    await expect(service.resolveAgentByKey(rawKey)).resolves.toBeNull();

    // 已过期
    (apiKeyModel.findOne as jest.Mock).mockReturnValueOnce(
      makeFindOne({ _id: { toString: () => 'k2' }, agentId: 'agent-1', isActive: true, expiresAt: past }),
    );
    service = buildService({ apiKeyModel });
    await expect(service.resolveAgentByKey(rawKey)).resolves.toBeNull();

    expect(apiKeyModel.findOne).toHaveBeenCalledWith({ keyFingerprint, isActive: true });
  });

  it('getKeyPlaintext: 解密返回明文；存量无密文返回 null', async () => {
    const service = buildService();
    const rawKey = `${AGENT_API_KEY_PREFIX}plaintextkey`;
    const { EncryptionUtil } = require('../../../../../src/shared/utils/encryption.util');
    const ciphertext = EncryptionUtil.encryptWithSecret(rawKey, 'test-encryption-key', 'ai-agent-team-agent-key-salt');

    const makeFindById = (doc: any) => ({ exec: async () => doc });
    const apiKeyModel = { findById: jest.fn() };
    (apiKeyModel.findById as jest.Mock).mockReturnValueOnce(
      makeFindById({ _id: { toString: () => 'k1' }, agentId: 'agent-1', keyCiphertext: ciphertext }),
    );
    let svc = new AgentApiKeyService(apiKeyModel as any, { findOne: () => ({}) } as any);
    await expect(svc.getKeyPlaintext('agent-1', 'k1')).resolves.toBe(rawKey);

    // 无密文（存量 sha256 旧 key）
    (apiKeyModel.findById as jest.Mock).mockReturnValueOnce(
      makeFindById({ _id: { toString: () => 'k2' }, agentId: 'agent-1' }),
    );
    svc = new AgentApiKeyService(apiKeyModel as any, { findOne: () => ({}) } as any);
    await expect(svc.getKeyPlaintext('agent-1', 'k2')).resolves.toBeNull();
  });

  it('getOrCreatePrimaryKeyPlaintext: 有 key 时返回最新 active 明文；无 key 时自动生成', async () => {
    const rawKey = `${AGENT_API_KEY_PREFIX}copyplaintext`;
    const { EncryptionUtil } = require('../../../../../src/shared/utils/encryption.util');
    const ciphertext = EncryptionUtil.encryptWithSecret(rawKey, 'test-encryption-key', 'ai-agent-team-agent-key-salt');

    // 有 key：解密返回明文
    const apiKeyModel = { findOne: jest.fn() };
    (apiKeyModel.findOne as jest.Mock).mockReturnValueOnce({
      sort: () => ({
        exec: async () => ({
          _id: { toString: () => 'k1' },
          agentId: 'agent-1',
          name: 'prod',
          keyPrefix: `${AGENT_API_KEY_PREFIX}copy`,
          keyCiphertext: ciphertext,
        }),
      }),
    });
    let service = new AgentApiKeyService(apiKeyModel as any, { findOne: () => ({}) } as any);
    await expect(service.getOrCreatePrimaryKeyPlaintext('agent-1')).resolves.toEqual({
      keyId: 'k1',
      name: 'prod',
      keyPrefix: `${AGENT_API_KEY_PREFIX}copy`,
      key: rawKey,
    });

    // 无 key：自动生成（generate → assertAgentExists + create）
    const agentModel = {
      findOne: () => ({ select: () => ({ lean: () => ({ exec: async () => ({ _id: 'agent-1' }) }) }) }),
    };
    const apiKeyModel2 = {
      findOne: () => ({ sort: () => ({ exec: async () => null }) }),
      create: async (doc: any) => ({ ...doc, _id: { toString: () => 'key-1' }, createdAt: new Date() }),
    };
    service = new AgentApiKeyService(apiKeyModel2 as any, agentModel as any);
    const result = await service.getOrCreatePrimaryKeyPlaintext('agent-1');
    expect(result.key).toMatch(new RegExp(`^${AGENT_API_KEY_PREFIX}[0-9a-f]+$`));
    expect(result.name).toBe('default');
    expect(result.keyId).toBe('key-1');
  });

  it('revoke: 将 isActive 置为 false', async () => {
    const save = jest.fn().mockResolvedValue(undefined);
    const apiKeyModel = {
      findById: () => ({ exec: async () => ({ agentId: 'agent-1', isActive: true, save }) }),
    };
    const service = buildService({ apiKeyModel });
    await service.revoke('agent-1', 'key-1');
    expect(save).toHaveBeenCalled();
  });

  it('rotate: 旧 key 失效 + 生成新 key 并记录 rotatedFromKeyId', async () => {
    const oldSave = jest.fn().mockResolvedValue(undefined);
    const oldDoc = { _id: { toString: () => 'old-key' }, agentId: 'agent-1', isActive: true, name: 'prod', save: oldSave };
    let created: any;
    const apiKeyModel = {
      findById: () => ({ exec: async () => oldDoc }),
      create: async (doc: any) => {
        created = doc;
        return { ...doc, _id: { toString: () => 'new-key' }, createdAt: new Date() };
      },
    };
    const service = buildService({ apiKeyModel });
    const result = await service.rotate('agent-1', 'old-key');

    expect(oldDoc.isActive).toBe(false);
    expect(created.rotatedFromKeyId).toBe('old-key');
    expect(result.key).toMatch(new RegExp(`^${AGENT_API_KEY_PREFIX}[0-9a-f]+$`));
  });

  it('generate: 不存在的 agent 抛 NotFound', async () => {
    const agentModel = {
      findOne: () => ({ select: () => ({ lean: () => ({ exec: async () => null }) }) }),
    };
    const service = buildService({ agentModel });
    await expect(service.generate('missing', {})).rejects.toThrow(/Agent not found/);
  });
});
