import { AgentMemorySchema } from './agent-memory.schema';

describe('AgentMemorySchema', () => {
  it('defines orchestration metadata fields and excludes content (D-031)', () => {
    const fields = Object.keys(AgentMemorySchema.obj);
    expect(fields).toEqual(
      expect.arrayContaining([
        'id',
        'agentId',
        'memoryRefId',
        'scopeType',
        'scopeId',
        'tier',
        'kind',
        'evaluation',
        'provenance',
        'status',
        'tags',
        'dedupKey',
      ]),
    );
    expect(fields).not.toContain('content');
  });

  it('defines review-state enum as candidate/active/superseded/archived (CRITICAL #4)', () => {
    const statusPath = AgentMemorySchema.path('status') as any;
    expect(statusPath.enumValues).toEqual(['candidate', 'active', 'superseded', 'archived']);
  });

  it('defines scopeType enum as self/team/org (P-004)', () => {
    const scopePath = AgentMemorySchema.path('scopeType') as any;
    expect(scopePath.enumValues).toEqual(['self', 'team', 'org']);
  });

  it('defines dedupKey unique partial index for active status (idempotency)', () => {
    const indexes = AgentMemorySchema.indexes() as Array<[Record<string, number>, Record<string, unknown>]>;
    const dedupIndex = indexes.find(([fields]) => Boolean(fields && fields.dedupKey === 1));
    expect(dedupIndex).toBeDefined();
    expect(dedupIndex![1]).toMatchObject({ unique: true });
  });
});
