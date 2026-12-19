import {
  botIdentityContentHash,
  botIdentityDisplayName,
  botIdentitySkillName,
  botIdentitySlug,
  buildBotIdentitySkillMarkdown,
  renderBotIdentityMarkdown,
} from './bot-identity.util';

const TEMPLATE = {
  name: 'bot-{noLower}',
  description: 'bot-{noLower}（{name}）身份与工作入口：我是谁、有哪些工具/技能、场景路由、如何自我更新。',
  category: 'rd-worker',
  tags: ['seagull', 'bot-identity', 'per-bot'],
  content: [
    '# bot-{noLower} 身份与工作入口',
    '',
    '- 工号：`{no}`',
    '- 名称：`{name}`',
    '- 项目：`{projectSlug}`',
    '- 工具：`{tools}`',
    '- 技能：`{skills}`',
    '',
    '{projectAuthSection}',
    '',
    '输入 `/{skillName} 检查更新`。',
    '',
  ].join('\n'),
};

const DATA = {
  no: 'B0005',
  name: '产品技术Leader',
  roleCode: 'technical-architect',
  projectId: '6b1853f8c4e9afd7b3e53262',
  projectSlug: 'seagull',
  tools: ['builtin.work.task.create', 'builtin.agent.bot.show'],
  skills: ['seagull-bot-rd-worker', 'rock-task-receipt'],
};

describe('botIdentitySkillName', () => {
  it('derives the lowercase DSH skill name from the bot number', () => {
    expect(botIdentitySkillName('B0005')).toBe('bot-b0005');
    expect(botIdentitySkillName(' B0004 ')).toBe('bot-b0004');
    expect(botIdentitySlug('B0005')).toBe('bot-b0005');
    expect(botIdentityDisplayName('B0005')).toBe('bot-b0005');
  });
});

describe('buildBotIdentitySkillMarkdown', () => {
  it('emits a loadable frontmatter block with a lowercase name', () => {
    const markdown = buildBotIdentitySkillMarkdown(TEMPLATE, DATA);
    const lines = markdown.split('\n');

    expect(lines[0]).toBe('---');
    expect(lines).toContain('name: bot-b0005');
    expect(lines).toContain('category: rd-worker');
    expect(lines).toContain('  - seagull');
    expect(lines[8]).toBe('---');
    expect(lines[9]).toBe('');
  });

  it('renders placeholders in both frontmatter and body', () => {
    const markdown = buildBotIdentitySkillMarkdown(TEMPLATE, DATA);

    expect(markdown).toContain('bot-b0005（产品技术Leader）身份与工作入口');
    expect(markdown).toContain('工号：`B0005`');
    expect(markdown).toContain('项目：`seagull`');
    expect(markdown).toContain('builtin.work.task.create, builtin.agent.bot.show');
    expect(markdown).toContain('seagull-bot-rd-worker, rock-task-receipt');
    expect(markdown).toContain('/bot-b0005 检查更新');
    expect(markdown).not.toContain('{no}');
    expect(markdown).not.toContain('{noLower}');
    expect(markdown).not.toContain('{projectSlug}');
    expect(markdown).not.toContain('{skillName}');
  });

  it('does not leak template-only flags into the deployed instance', () => {
    const markdown = buildBotIdentitySkillMarkdown(TEMPLATE, DATA);

    expect(markdown).not.toContain('deployToExecutor');
    expect(markdown).not.toContain('perBotIdentity');
  });

  it('quotes YAML scalars that contain punctuation', () => {
    const markdown = buildBotIdentitySkillMarkdown(TEMPLATE, DATA);
    const description = markdown
      .split('\n')
      .find((line) => line.startsWith('description:'));

    expect(description).toBeDefined();
    expect(description?.startsWith('description: "')).toBe(true);
  });
});

describe('renderBotIdentityMarkdown', () => {
  it('keeps the body-only rendering contract', () => {
    const body = renderBotIdentityMarkdown('# {name} ({no})', DATA);

    expect(body).toBe('# 产品技术Leader (B0005)');
  });
});

describe('project token section', () => {
  it('renders the default token step for project bots', () => {
    const markdown = buildBotIdentitySkillMarkdown(TEMPLATE, DATA);

    expect(markdown).toContain('## 默认第一步：生成并注册 bot 身份 token');
    expect(markdown).toContain('~/.cache/seagull/bin/seagull-bot-token --version');
    expect(markdown).toContain('seagull-bot-token-install');
    expect(markdown).toContain('~/.cache/seagull/bin/seagull-bot-token --bot B0005 --agent-name <agentName> --session-id');
    expect(markdown).toContain('agent-session-recording');
    expect(markdown).toContain('seagull_register_bot_session');
    expect(markdown).toContain('~/.cache/seagull/bin');
    expect(markdown).toContain('SEAGULL-BOT-AUTH');
    expect(markdown).toContain('agentName=<agentName>');
    expect(markdown).toContain('botSessionAuth');
    expect(markdown).toContain('项目工作目录');
    expect(markdown).not.toContain('{projectAuthSection}');
  });

  it('renders the global token step for global bots', () => {
    const markdown = buildBotIdentitySkillMarkdown(TEMPLATE, {
      ...DATA,
      projectId: undefined,
      projectSlug: undefined,
    });

    expect(markdown).toContain('## 默认第一步：生成并注册 bot 身份 token');
    expect(markdown).toContain('~/.cache/seagull/bin/seagull-bot-token --bot B0005 --agent-name <agentName> --session-id');
    expect(markdown).toContain('agent-session-recording');
    expect(markdown).toContain('seagull_register_bot_session');
    expect(markdown).toContain('SEAGULL-BOT-AUTH');
    expect(markdown).toContain('agentName=<agentName>');
    expect(markdown).toContain('botSessionAuth');
    expect(markdown).toContain('全局 bot');
    expect(markdown).not.toContain('项目工作目录');
    expect(markdown).not.toContain('{projectAuthSection}');
  });
});

describe('botIdentityContentHash', () => {
  it('is stable and changes with the content', () => {
    const markdown = buildBotIdentitySkillMarkdown(TEMPLATE, DATA);

    expect(botIdentityContentHash(markdown)).toBe(botIdentityContentHash(markdown));
    expect(botIdentityContentHash(markdown)).not.toBe(botIdentityContentHash(`${markdown}\n`));
    expect(botIdentityContentHash(markdown)).toMatch(/^[0-9a-f]{64}$/);
  });
});
