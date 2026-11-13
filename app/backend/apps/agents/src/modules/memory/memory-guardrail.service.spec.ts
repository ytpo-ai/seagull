import { MemoryGuardrailService } from './memory-guardrail.service';

describe('MemoryGuardrailService', () => {
  it('resolveReadableScopes maps D-015', () => {
    const service = new MemoryGuardrailService({} as any);
    expect(service.resolveReadableScopes('core_kernel')).toEqual(['self', 'team', 'org']);
    expect(service.resolveReadableScopes('manager')).toEqual(['self', 'team']);
    expect(service.resolveReadableScopes('executor')).toEqual(['self', 'team']);
    expect(service.resolveReadableScopes('intern')).toEqual([]);
    expect(service.resolveReadableScopes()).toEqual(['self']);
  });

  it('requiresReview: core/team/org need review (G-5)', () => {
    const service = new MemoryGuardrailService({} as any);
    expect(service.requiresReview('core', 'self')).toBe(true);
    expect(service.requiresReview('semantic', 'team')).toBe(true);
    expect(service.requiresReview('semantic', 'org')).toBe(true);
    expect(service.requiresReview('semantic', 'self')).toBe(false);
  });

  it('writeCandidate rejects missing provenance (provenance guard)', async () => {
    const service = new MemoryGuardrailService({} as any);
    await expect(
      service.writeCandidate({
        agentId: 'a',
        scopeType: 'self',
        scopeId: 'a',
        tier: 'core',
        kind: 'fact',
        provenance: {} as any,
        dedupKey: 'k',
      }),
    ).rejects.toThrow(/provenance/);
  });

  it('writeCandidate always stores candidate status (G-5: agent 只能写 candidate)', async () => {
    const model = {
      findOne: () => ({ lean: () => ({ exec: async () => null }) }),
      create: async (doc: any) => doc,
    };
    const service = new MemoryGuardrailService(model as any);
    const doc = await service.writeCandidate({
      agentId: 'a',
      scopeType: 'self',
      scopeId: 'a',
      tier: 'semantic',
      kind: 'fact',
      provenance: { source: 'run' },
      dedupKey: 'k',
      tags: [],
    });
    expect(doc.status).toBe('candidate');
  });

  it('promote transitions candidate → active', async () => {
    const model = {
      findOneAndUpdate: () => ({ exec: async () => ({ status: 'active' }) }),
    };
    const service = new MemoryGuardrailService(model as any);
    const doc = await service.promote('m-1');
    expect(doc?.status).toBe('active');
  });
});
