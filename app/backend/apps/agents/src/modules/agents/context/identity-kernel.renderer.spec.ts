import { renderIdentityKernel } from './identity-kernel.renderer';

const identityMemoContent = [
  '# 身份与职责',
  '',
  '## Agent Profile',
  '- **Agent 名称**：张三',
  '- **角色ID**：technical-architect',
  '- **描述**：负责系统架构设计',
  '- **系统提示词摘要**：你是一个架构师（应被剔除）',
  '- **创建时间**：2026-01-01',
  '- **激活状态**：是',
  '',
  '## 技能矩阵',
  '| 技能名称 | 熟练度 |',
  '|---------|--------|',
  '| TypeScript | 高级 |',
  '',
  '## 能力域',
  '- **主要领域**：后端、云原生',
  '- **工具集（ID 列表）**：',
  '  - builtin.tool.a',
  '  - builtin.tool.b',
  '- **模型能力**：reasoning、coding',
  '',
  '## 工作风格',
  '- 工作伦理：90/100',
  '- 创造力：80/100',
  '- 领导力：70/100',
  '- 团队协作：85/100',
  '- 学习能力：95/100',
  '',
  '## 元信息',
  '- version: 123',
].join('\n');

describe('renderIdentityKernel', () => {
  it('renders compact kernel from identity memo', () => {
    const kernel = renderIdentityKernel([{ id: 'm1', title: '身份与职责', content: identityMemoContent, version: 3 }]);

    expect(kernel).not.toBeNull();
    expect(kernel!.version).toBe(3);
    expect(kernel!.content).toContain('[记忆·身份内核 v3]');
    expect(kernel!.content).toContain('我是 张三');
    expect(kernel!.content).toContain('角色 technical-architect');
    expect(kernel!.content).toContain('负责系统架构设计');
    expect(kernel!.content).toContain('能力域：后端、云原生');
    expect(kernel!.content).toContain('模型能力：reasoning、coding');
    expect(kernel!.content).toContain('工作风格：');
    expect(kernel!.content).toContain('工作伦理 90');
    expect(kernel!.content).toContain('学习能力 95');
  });

  it('excludes redundant sections duplicated with systemPrompt/toolset', () => {
    const kernel = renderIdentityKernel([{ content: identityMemoContent, version: 2 }]);

    expect(kernel).not.toBeNull();
    expect(kernel!.content).not.toContain('技能矩阵');
    expect(kernel!.content).not.toContain('系统提示词摘要');
    expect(kernel!.content).not.toContain('工具集');
    expect(kernel!.content).not.toContain('builtin.tool.a');
    expect(kernel!.content).not.toContain('创建时间');
    expect(kernel!.content).not.toContain('元信息');
  });

  it('returns null when no identity memo content', () => {
    expect(renderIdentityKernel(undefined)).toBeNull();
    expect(renderIdentityKernel(null)).toBeNull();
    expect(renderIdentityKernel([])).toBeNull();
    expect(renderIdentityKernel([{ title: 'x', content: '' }])).toBeNull();
  });

  it('falls back to version 1 when version is missing', () => {
    const kernel = renderIdentityKernel([{ content: identityMemoContent }]);
    expect(kernel!.version).toBe(1);
    expect(kernel!.content).toContain('[记忆·身份内核 v1]');
  });
});
