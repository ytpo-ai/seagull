import { ContextStrategyService } from './context-strategy.service';

describe('ContextStrategyService', () => {
  const service = new ContextStrategyService();

  // ===== parseLeveledActivationTags =====

  it('parses valid activation tags', () => {
    const tags = ['1:rock:must', '2:executor:enable', '3:health:no'];
    const result = service.parseLeveledActivationTags(tags);
    expect(result).toEqual([
      { level: 1, label: 'rock', rule: 'must' },
      { level: 2, label: 'executor', rule: 'enable' },
      { level: 3, label: 'health', rule: 'no' },
    ]);
  });

  it('ignores non-activation tags and malformed tags', () => {
    const tags = ['1:rock:must', 'onboarding', 'rock', 'task', '', 'x:y', 'a:b:c:d'];
    const result = service.parseLeveledActivationTags(tags);
    expect(result).toEqual([{ level: 1, label: 'rock', rule: 'must' }]);
  });

  it('rejects invalid level or rule', () => {
    const tags = ['0:rock:must', '-1:rock:must', 'abc:rock:must', '1:rock:invalid'];
    expect(service.parseLeveledActivationTags(tags)).toEqual([]);
  });

  // ===== evaluateLeveledActivationTags =====

  it('activates when all must rules match context tags', () => {
    const tags = [
      { level: 1, label: 'rock', rule: 'must' as const },
      { level: 2, label: 'executor', rule: 'must' as const },
    ];
    const result = service.evaluateLeveledActivationTags(tags, ['rock', 'executor']);
    expect(result.active).toBe(true);
  });

  it('deactivates when a must rule does not match', () => {
    const tags = [
      { level: 1, label: 'rock', rule: 'must' as const },
      { level: 2, label: 'executor', rule: 'must' as const },
    ];
    const result = service.evaluateLeveledActivationTags(tags, ['rock']);
    expect(result.active).toBe(false);
    expect(result.reason).toContain('level=2');
  });

  it('deactivates when a no rule matches', () => {
    const tags = [
      { level: 1, label: 'rock', rule: 'must' as const },
      { level: 2, label: 'executor', rule: 'no' as const },
    ];
    const result = service.evaluateLeveledActivationTags(tags, ['rock', 'executor']);
    expect(result.active).toBe(false);
    expect(result.reason).toContain('no rule');
  });

  it('enable rule does not block activation when unmatched', () => {
    const tags = [
      { level: 1, label: 'rock', rule: 'must' as const },
      { level: 2, label: 'health-check', rule: 'enable' as const },
    ];
    const result = service.evaluateLeveledActivationTags(tags, ['rock']);
    expect(result.active).toBe(true);
  });

  it('sorts levels ascending and evaluates in order', () => {
    const tags = [
      { level: 3, label: 'health', rule: 'must' as const },
      { level: 1, label: 'rock', rule: 'must' as const },
      { level: 2, label: 'executor', rule: 'must' as const },
    ];
    const result = service.evaluateLeveledActivationTags(tags, ['rock', 'executor']);
    // level=1 rock ✓, level=2 executor ✓, level=3 health ✗
    expect(result.active).toBe(false);
    expect(result.reason).toContain('level=3');
  });

  it('same level with multiple must: all must pass', () => {
    const tags = [
      { level: 1, label: 'rock', rule: 'must' as const },
      { level: 1, label: 'executor', rule: 'must' as const },
    ];
    const result = service.evaluateLeveledActivationTags(tags, ['rock']);
    expect(result.active).toBe(false);
  });

  it('same level: no takes priority over must', () => {
    const tags = [
      { level: 1, label: 'rock', rule: 'must' as const },
      { level: 1, label: 'executor', rule: 'no' as const },
    ];
    const result = service.evaluateLeveledActivationTags(tags, ['rock', 'executor']);
    expect(result.active).toBe(false);
  });

  // ===== shouldActivateSkillContent =====

  it('activates all content when no skillActivation is set (backward compatible)', () => {
    const activated = service.shouldActivateSkillContent(
      { id: 's1', name: 'test', description: '', tags: [], proficiencyLevel: 'beginner' },
      { id: 't1', title: 'x', description: '', type: 'test', priority: 'medium' } as any,
      { task: {} as any, previousMessages: [], workingMemory: new Map() } as any,
    );
    expect(activated).toBe(true);
  });

  describe('precise mode', () => {
    const makeContext = (skillIds: string[]) => ({
      task: {} as any,
      previousMessages: [],
      workingMemory: new Map(),
      collaborationContext: {
        skillActivation: { mode: 'precise', skillIds },
      },
    } as any);

    it('activates skill in whitelist', () => {
      const activated = service.shouldActivateSkillContent(
        { id: 'skill-a', name: 'A', description: '', tags: [], proficiencyLevel: 'beginner' },
        { id: 't1', title: 'x', description: '', type: 'test', priority: 'medium' } as any,
        makeContext(['skill-a', 'skill-b']),
      );
      expect(activated).toBe(true);
    });

    it('deactivates skill not in whitelist', () => {
      const activated = service.shouldActivateSkillContent(
        { id: 'skill-c', name: 'C', description: '', tags: [], proficiencyLevel: 'beginner' },
        { id: 't1', title: 'x', description: '', type: 'test', priority: 'medium' } as any,
        makeContext(['skill-a', 'skill-b']),
      );
      expect(activated).toBe(false);
    });
  });

  describe('tags mode', () => {
    const makeContext = (contextTags: string[]) => ({
      task: {} as any,
      previousMessages: [],
      workingMemory: new Map(),
      collaborationContext: {
        skillActivation: { mode: 'tags', tags: contextTags },
      },
    } as any);

    const makeSkill = (activationTags: string[], tags: string[] = []) => ({
      id: 's1',
      name: 'rock-check',
      description: '',
      tags,
      activationTags,
      proficiencyLevel: 'beginner' as const,
    });

    it('activates when must tags match', () => {
      const activated = service.shouldActivateSkillContent(
        makeSkill(['1:rock:must', '2:executor:must']),
        { id: 't1', title: 'x', description: '', type: 'test', priority: 'medium' } as any,
        makeContext(['rock', 'executor']),
      );
      expect(activated).toBe(true);
    });

    it('deactivates when must tag missing', () => {
      const activated = service.shouldActivateSkillContent(
        makeSkill(['1:rock:must']),
        { id: 't1', title: 'x', description: '', type: 'test', priority: 'medium' } as any,
        makeContext(['other']),
      );
      expect(activated).toBe(false);
    });

    it('deactivates when skill has no activation tags', () => {
      const activated = service.shouldActivateSkillContent(
        makeSkill([], ['onboarding', 'tool']),
        { id: 't1', title: 'x', description: '', type: 'test', priority: 'medium' } as any,
        makeContext(['rock']),
      );
      expect(activated).toBe(false);
    });

    it('reads activationTags only, not plain tags with activation-like format', () => {
      const activated = service.shouldActivateSkillContent(
        makeSkill([], ['1:rock:must']),
        { id: 't1', title: 'x', description: '', type: 'test', priority: 'medium' } as any,
        makeContext(['rock']),
      );
      expect(activated).toBe(false);
    });

    it('activates all when contextTags is empty', () => {
      const activated = service.shouldActivateSkillContent(
        makeSkill([], ['onboarding']),
        { id: 't1', title: 'x', description: '', type: 'test', priority: 'medium' } as any,
        makeContext([]),
      );
      expect(activated).toBe(true);
    });

    it('no rule blocks activation when label matches', () => {
      const activated = service.shouldActivateSkillContent(
        makeSkill(['1:rock:must', '2:executor:no']),
        { id: 't1', title: 'x', description: '', type: 'test', priority: 'medium' } as any,
        makeContext(['rock', 'executor']),
      );
      expect(activated).toBe(false);
    });
  });
});