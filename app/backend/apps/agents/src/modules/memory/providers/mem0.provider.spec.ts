import axios from 'axios';
import { Mem0Provider } from './mem0.provider';

const makeConfigService = () => ({
  get: (key: string) => {
    if (key === 'memory.mem0') {
      return { apiUrl: 'http://mem0:8080', apiKey: '', timeoutMs: 800, maxRetries: 3 };
    }
    return undefined;
  },
});

describe('Mem0Provider', () => {
  afterEach(() => jest.restoreAllMocks());

  it('forces scope into filters and throws without scope (cross-tenant guard)', () => {
    const provider = new Mem0Provider(makeConfigService() as any);
    expect(() => (provider as any).buildFilters([])).toThrow(/scope/);
    const filters = (provider as any).buildFilters([{ type: 'self', id: 'agent-1' }]);
    expect(filters).toEqual({ user_id: 'agent-1' });
  });

  it('recall maps results with scoreDetail and providerId', async () => {
    jest.spyOn(axios, 'request').mockResolvedValue({
      data: { results: [{ id: 'm-1', score: 0.82, explanation: { cosine_similarity: 0.82 } }] },
    } as any);
    const provider = new Mem0Provider(makeConfigService() as any);
    const hits = await provider.recall({
      agentId: 'agent-1',
      scopes: [{ type: 'self', id: 'agent-1' }],
      tiers: ['semantic'],
      query: '部署失败',
      keywords: ['部署'],
      topK: 4,
      maxTokens: 600,
    });

    expect(hits).toHaveLength(1);
    expect(hits[0].providerId).toBe('mem0');
    expect(hits[0].record.memoryRefId).toBe('m-1');
    expect(hits[0].scoreDetail?.cosine).toBe(0.82);
  });

  it('write is idempotent (eventId = attemptId) and returns memoryIds', async () => {
    jest
      .spyOn(axios, 'request')
      .mockResolvedValueOnce({ data: [{ id: 'm-1' }] } as any)
      .mockResolvedValueOnce({ data: [{ id: 'm-2' }] } as any);
    const provider = new Mem0Provider(makeConfigService() as any);
    const record = {
      agentId: 'a',
      scope: { type: 'self' as const, id: 'a' },
      tier: 'semantic' as const,
      kind: 'fact' as const,
      evaluation: { importance: 0, outcomeScore: 0, accessCount: 0 },
      provenance: { source: 'run' as const },
      status: 'candidate' as const,
      tags: [] as string[],
    };

    const result = await provider.write({
      records: [record, record],
      contents: ['内容1', '内容2'],
      attemptId: 'run-1',
      mode: 'append',
    });

    expect(result.eventId).toBe('run-1');
    expect(result.accepted).toBe(2);
    expect(result.memoryIds).toEqual(['m-1', 'm-2']);
  });
});
