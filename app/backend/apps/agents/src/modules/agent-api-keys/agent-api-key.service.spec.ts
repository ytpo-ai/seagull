import { createHash } from 'crypto';
import { AgentApiKeyService } from './agent-api-key.service';

const AGENT_API_KEY_PREFIX = 'sk-agent-';

describe('AgentApiKeyService', () => {
  function buildService(overrides: { apiKeyModel?: any; agentModel?: any } = {}) {
    const agentModel = overrides.agentModel || {
      findOne: () => ({ select: () => ({ lean: () => ({ exec: async () => ({ _id: 'agent-1' }) }) }) }),
    };
    const apiKeyModel = overrides.apiKeyModel || {};
    return new AgentApiKeyService(apiKeyModel as any, agentModel as any);
  }

  it('generate: 存储为 sha256 哈希，明文仅返回一次', async () => {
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
    expect(stored.keyHash).toBe(createHash('sha256').update(result.key).digest('hex'));
    expect(JSON.stringify(stored)).not.toContain(result.key.slice(AGENT_API_KEY_PREFIX.length));
    expect(stored.isActive).toBe(true);
    expect(stored.agentId).toBe('agent-1');
  });

  it('resolveAgentByKey: 有效 key 返回 agentId；无效/失效/过期返回 null', async () => {
    const rawKey = `${AGENT_API_KEY_PREFIX}deadbeef`;
    const keyHash = createHash('sha256').update(rawKey).digest('hex');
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

    expect(apiKeyModel.findOne).toHaveBeenCalledWith({ keyHash, isActive: true });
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
