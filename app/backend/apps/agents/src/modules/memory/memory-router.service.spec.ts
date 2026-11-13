import { MemoryRouterService } from './memory-router.service';

describe('MemoryRouterService', () => {
  const makeService = (
    opts: { provider?: any; readable?: string[]; timeoutMs?: number; alertEnabled?: boolean; handoverModel?: any } = {},
  ) => {
    const provider = opts.provider || {
      id: 'mem0',
      capabilities: ['vector'],
      health: async () => ({ ok: true }),
      recall: async () => [],
    };
    const registry = {
      get: (id: string) => (id === 'mem0' ? provider : undefined),
      list: () => [provider],
    };
    const guardrail = {
      resolveReadableScopes: () => opts.readable ?? ['self', 'team', 'org'],
    };
    const configService = {
      get: (key: string) => {
        if (key === 'memory.recall.timeoutMs') return opts.timeoutMs ?? 800;
        if (key === 'memory.degraded.alertEnabled') return opts.alertEnabled ?? true;
        return undefined;
      },
    };
    const published: any[] = [];
    const messageBus = { publish: async (_topic: string, message: any) => published.push(message) };
    const handoverModel = opts.handoverModel || {
      find: () => ({ lean: () => ({ exec: async () => [] }) }),
    };
    const service = new MemoryRouterService(
      registry as any,
      guardrail as any,
      configService as any,
      messageBus as any,
      handoverModel as any,
    );
    return { service, published, provider };
  };

  const baseReq = () => ({
    agentId: 'a1',
    scopes: [
      { type: 'self' as const, id: 'a1' },
      { type: 'team' as const, id: 'p1' },
    ],
    tiers: ['semantic' as const],
    query: 'x',
    keywords: [],
    topK: 4,
    maxTokens: 600,
    roleTier: 'executor' as const,
  });

  it('V6: recall timeout degrades within budget, emits alert, does not throw', async () => {
    const { service, published } = makeService({
      provider: {
        id: 'mem0',
        capabilities: ['vector'],
        health: async () => ({ ok: true }),
        recall: () => new Promise(() => {}), // 永不 resolve，触发超时降级
      },
      timeoutMs: 30,
    });

    const result = await service.recall(baseReq());

    expect(result.degraded).toBe(true);
    expect(result.hits).toEqual([]);
    expect(published).toHaveLength(1);
    expect(published[0].payload.eventType).toBe('agent.memory.degraded');
    expect(published[0].payload.data.messageType).toBe('system_alert');
  });

  it('filters scopes by readable scopes (D-015)', async () => {
    let receivedScopes: any = null;
    const { service } = makeService({
      readable: ['self'],
      provider: {
        id: 'mem0',
        capabilities: ['vector'],
        health: async () => ({ ok: true }),
        recall: async (req: any) => {
          receivedScopes = req.scopes;
          return [];
        },
      },
    });

    await service.recall(baseReq());

    expect(receivedScopes).toEqual([{ type: 'self', id: 'a1' }]);
  });

  it('short-circuits degraded provider without calling recall', async () => {
    let called = false;
    const { service } = makeService({
      provider: {
        id: 'mem0',
        capabilities: ['vector'],
        health: async () => ({ ok: true }),
        recall: async () => {
          called = true;
          return [];
        },
      },
    });
    (service as any).degradedProviders.add('mem0');

    const result = await service.recall(baseReq());

    expect(result.degraded).toBe(true);
    expect(called).toBe(false);
  });

  it('M5: merges inherited source memories into recall (D-026 继承合并)', async () => {
    const recalledAgentIds: string[] = [];
    const { service } = makeService({
      handoverModel: {
        find: () => ({ lean: () => ({ exec: async () => [{ fromAgentId: 'a0', toAgentId: 'a1', status: 'completed' }] }) }),
      },
      provider: {
        id: 'mem0',
        capabilities: ['vector'],
        health: async () => ({ ok: true }),
        recall: async (req: any) => {
          recalledAgentIds.push(req.agentId);
          if (req.agentId === 'a1') {
            return [
              {
                record: { id: 'r1', memoryRefId: 'mr1', agentId: 'a1', scope: { type: 'self', id: 'a1' } },
                score: 0.9,
                providerId: 'mem0',
                content: 'own',
              },
            ];
          }
          return [
            {
              record: { id: 'r2', memoryRefId: 'mr2', agentId: 'a0', scope: { type: 'self', id: 'a0' } },
              score: 0.8,
              providerId: 'mem0',
              content: 'inherited',
            },
          ];
        },
      },
    });

    const result = await service.recall({
      ...baseReq(),
      agentId: 'a1',
      scopes: [{ type: 'self', id: 'a1' }],
    });

    expect(recalledAgentIds).toEqual(['a1', 'a0']);
    expect(result.hits.map((hit) => hit.content)).toEqual(['own', 'inherited']);
    expect(result.degraded).toBe(false);
  });
});
