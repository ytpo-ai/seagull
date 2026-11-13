import { MemoryExportService } from './memory-export.service';

describe('MemoryExportService', () => {
  const metadata = (id: string, memoryRefId: string) => ({
    id,
    agentId: 'a1',
    memoryRefId,
    scopeType: 'self',
    scopeId: 'a1',
    tier: 'core',
    kind: 'fact',
    status: 'active',
    tags: [],
    dedupKey: `k-${id}`,
  });

  const makeService = (overrides: { agentMemoryModel?: any; registry?: any } = {}) => {
    const agentMemoryModel = overrides.agentMemoryModel || {
      find: () => ({ lean: () => ({ exec: async () => [] }) }),
    };
    const registry = overrides.registry || {
      get: () => undefined,
    };
    return new MemoryExportService(agentMemoryModel, registry);
  };

  it('exports metadata + Mem0 content snapshot (B6 自包含包)', async () => {
    const service = makeService({
      agentMemoryModel: {
        find: () => ({ lean: () => ({ exec: async () => [metadata('m1', 'mem0-1')] }) }),
      },
      registry: {
        get: (id: string) =>
          id === 'mem0'
            ? { fetchContents: async (ids: string[]) => ids.map((memoryRefId) => ({ memoryRefId, content: `content-${memoryRefId}` })) }
            : undefined,
      },
    });

    const pkg = await service.export('a1');

    expect(pkg.metadata).toHaveLength(1);
    expect(pkg.contentSnapshot.provider).toBe('mem0');
    expect(pkg.contentSnapshot.entries).toEqual([{ memoryRefId: 'mem0-1', content: 'content-mem0-1' }]);
    expect(pkg.snapshotErrors).toEqual([]);
  });

  it('records snapshotErrors for failed fetch without breaking the package (S2 引用失效救援)', async () => {
    const service = makeService({
      agentMemoryModel: {
        find: () => ({ lean: () => ({ exec: async () => [metadata('m1', 'mem0-1'), metadata('m2', 'mem0-2')] }) }),
      },
      registry: {
        get: (id: string) =>
          id === 'mem0'
            ? {
                fetchContents: async (ids: string[]) =>
                  ids.map((memoryRefId) =>
                    memoryRefId === 'mem0-1'
                      ? { memoryRefId, content: 'ok' }
                      : { memoryRefId, error: 'not found' },
                  ),
              }
            : undefined,
      },
    });

    const pkg = await service.export('a1');

    expect(pkg.contentSnapshot.entries).toHaveLength(2);
    expect(pkg.snapshotErrors).toEqual([{ memoryRefId: 'mem0-2', error: 'not found' }]);
  });
});
