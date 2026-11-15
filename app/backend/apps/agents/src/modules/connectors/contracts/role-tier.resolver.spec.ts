import { isClaimableRoleTier, resolveContextLayers, resolveRoleTier } from './role-tier.resolver';

describe('role-tier.resolver', () => {
  it('resolveRoleTier maps D-007', () => {
    expect(resolveRoleTier('executive-lead')).toBe('core_kernel');
    expect(resolveRoleTier('human-resources-manager')).toBe('core_kernel');
    expect(resolveRoleTier('product-manager')).toBe('manager');
    expect(resolveRoleTier('technical-architect')).toBe('manager');
    expect(resolveRoleTier('fullstack-engineer')).toBe('executor');
    expect(resolveRoleTier('devops-engineer')).toBe('executor');
    expect(resolveRoleTier()).toBe('executor');
  });

  it('isClaimableRoleTier: 仅 core_kernel 与专属助理不可认领（manager/executor/intern 放行）', () => {
    expect(isClaimableRoleTier('executive-lead')).toBe(false);
    expect(isClaimableRoleTier('human-resources-manager')).toBe(false);
    expect(isClaimableRoleTier('human-exclusive-assistant')).toBe(false);
    expect(isClaimableRoleTier('product-manager')).toBe(true);
    expect(isClaimableRoleTier('technical-architect')).toBe(true);
    expect(isClaimableRoleTier('fullstack-engineer')).toBe(true);
    expect(isClaimableRoleTier('temporary-worker')).toBe(true);
    expect(isClaimableRoleTier()).toBe(true);
  });

  it('resolveContextLayers: 场景默认 + 启动配置覆盖（D-016）', () => {    expect(resolveContextLayers('chat')).toEqual(['identity', 'memory']);
    expect(resolveContextLayers('plan')).toEqual(['identity', 'memory', 'plan']);
    // 未知场景回退全局默认
    expect(resolveContextLayers('unknown')).toEqual(['identity', 'memory']);
    // enabled 追加
    expect(resolveContextLayers('chat', { enabledLayers: ['collaboration'] })).toEqual([
      'identity',
      'memory',
      'collaboration',
    ]);
    // disabled 移除
    expect(resolveContextLayers('plan', { disabledLayers: ['plan'] })).toEqual(['identity', 'memory']);
  });
});
