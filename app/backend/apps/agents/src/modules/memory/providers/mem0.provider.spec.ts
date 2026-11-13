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

  it('recall posts to /search with top_k and maps scoreDetail from score_details', async () => {
    let captured: any;
    jest.spyOn(axios, 'request').mockImplementation(async (cfg: any) => {
      captured = cfg;
      return {
        data: {
          results: [
            { id: 'm-1', score: 0.82, score_details: { semantic_score: 0.81, bm25_score: 0, final_score: 0.82 } },
          ],
        },
      };
    });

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

    // v2.2.1 端点 + 参数契约
    expect(captured.url).toBe('/search');
    expect(String(captured.method).toLowerCase()).toBe('post');
    expect(captured.data.top_k).toBe(4);
    expect(captured.data.explain).toBe(true);
    expect(captured.data.limit).toBeUndefined();
    expect(captured.data.filters).toEqual({ user_id: 'agent-1' });

    expect(hits).toHaveLength(1);
    expect(hits[0].providerId).toBe('mem0');
    expect(hits[0].record.memoryRefId).toBe('m-1');
    expect(hits[0].scoreDetail?.cosine).toBe(0.81);
  });

  it('write posts to /memories, is idempotent (eventId = attemptId), and parses {results:[...]}', async () => {
    let captured: any;
    let call = 0;
    jest.spyOn(axios, 'request').mockImplementation(async (cfg: any) => {
      captured = cfg;
      call += 1;
      return { data: { results: [{ id: `m-${call}` }] } };
    });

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

    expect(captured.url).toBe('/memories');
    expect(String(captured.method).toLowerCase()).toBe('post');
    expect(captured.data.metadata.attempt_id).toBe('run-1');
    expect(result.eventId).toBe('run-1');
    expect(result.accepted).toBe(2);
    expect(result.memoryIds).toEqual(['m-1', 'm-2']);
  });

  it('forget deletes /memories/{id}', async () => {
    let captured: any;
    jest.spyOn(axios, 'request').mockImplementation(async (cfg: any) => {
      captured = cfg;
      return { data: {} };
    });

    const provider = new Mem0Provider(makeConfigService() as any);
    await provider.forget!({ agentId: 'a', recordIds: ['m-1'] });

    expect(captured.url).toBe('/memories/m-1');
    expect(String(captured.method).toLowerCase()).toBe('delete');
  });
});
