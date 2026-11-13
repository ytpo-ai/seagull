import {
  MEMORY_CAPABILITIES,
  MEMORY_SCOPE_TYPES,
  MEMORY_STATUSES,
  MemoryHit,
  MemoryProvider,
  MemoryRecord,
} from './memory-provider.interface';

describe('MemoryProvider SPI contract', () => {
  it('exposes documented capability / status / scope literals', () => {
    expect(MEMORY_CAPABILITIES).toEqual(
      expect.arrayContaining(['keyword', 'vector', 'graph', 'temporal', 'extract', 'team', 'audit']),
    );
    expect(MEMORY_STATUSES).toEqual(['candidate', 'active', 'superseded', 'archived']);
    expect(MEMORY_SCOPE_TYPES).toEqual(['self', 'team', 'org']);
  });

  it('reference provider honors recall scoreDetail + write attemptId contract', async () => {
    const provider: MemoryProvider = {
      id: 'reference',
      capabilities: ['keyword'],
      health: async () => ({ ok: true }),
      recall: async () => [
        {
          record: {} as MemoryRecord,
          score: 1,
          scoreDetail: { keyword: 1 },
          providerId: 'reference',
        } as MemoryHit,
      ],
      write: async (req) => {
        if (!req.attemptId) throw new Error('attemptId required');
        return { accepted: req.records.length, eventId: req.attemptId };
      },
    };

    const hits = await provider.recall({} as never);
    expect(hits[0].scoreDetail).toBeDefined();
    expect(hits[0].providerId).toBe('reference');

    const writeResult = await provider.write!({ records: [], attemptId: 'run-1', mode: 'append' });
    expect(writeResult.eventId).toBe('run-1');
  });

  it('write carries content separately from metadata (D-031: metadata excludes content)', async () => {
    let received: any = null;
    const provider: MemoryProvider = {
      id: 'content-store',
      capabilities: ['vector'],
      health: async () => ({ ok: true }),
      recall: async () => [],
      write: async (req) => {
        received = req;
        return { accepted: req.records.length, eventId: req.attemptId, memoryIds: [] };
      },
    };

    await provider.write!({
      records: [
        {
          agentId: 'a',
          scope: { type: 'self', id: 'a' },
          tier: 'semantic',
          kind: 'fact',
          evaluation: { importance: 0, outcomeScore: 0, accessCount: 0 },
          provenance: { source: 'run' },
          status: 'candidate',
          tags: [],
        },
      ],
      contents: ['内容只进外部真相源'],
      attemptId: 'run-2',
      mode: 'append',
    });

    expect(received.contents).toEqual(['内容只进外部真相源']);
    expect(received.records[0]).not.toHaveProperty('content');
  });
});
