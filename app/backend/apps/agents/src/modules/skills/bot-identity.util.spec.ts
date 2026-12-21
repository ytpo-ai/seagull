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
    '> 你的 MCP server：`seagull-{no}` **只用你自己的 MCP 工具**：只调用你自己的工具，`arguments` 里带 `botSessionAuth`。不要尝试调用其它 bot 的 MCP 工具，即使它们出现在工具列表里。',
    '',
    '## 默认第一步：生成并注册 bot 身份 token',
    '',
    '> 开始任何任务前，先生成 bot 身份 token 标记、放入会话上下文并通过 MCP 显式注册；失败即停止，不要跳过本步骤。',
    '',
    '1. 先检查工具是否存在：运行 `~/.cache/seagull/bin/seagull-bot-token --version`；存在且返回正常 → 直接进入第 3 步。',
    '2. 工具不存在 → 激活 `seagull-bot-token-install` 技能，按其步骤从 Rock 随仓的预编译 bin 重新复制到 `~/.cache/seagull/bin/`；仍失败即停止并向用户报告。',
    '3. 用 `agent-session-recording` 技能取当前会话标识：Agent Name（记为 `<agentName>`，如 `dsh`）与 session id（记为 `<agentSessionId>`），分别作为下面 `--agent-name` / `--session-id` 的值。',
    '4. 运行：`~/.cache/seagull/bin/seagull-bot-token --bot {no} --agent-name <agentName> --session-id <agentSessionId>`。',
    '5. 在**你自己的 MCP server**（`seagull-{no}`）上完成显式注册：在你的工具列表里按 server 名 `seagull-{no}` 检索，找到注册工具 `seagull_register_bot_session`（如 DSH/opencode 里是 `mcp__seagull-{no}__seagull_register_bot_session`），在 `arguments` 里带 `botSessionAuth` 字段（值为上面生成的整行标记）；注册成功后再调其它工具。',
    '6. **兜底**：若工具列表里根本没有 `seagull-{no}` 的任何工具，说明 MCP server 未连接。此时直接 HTTP 直连：`POST http://127.0.0.1:4090/v1/bots/{no}/mcp`（头 `Authorization: Bearer <relay key>`），用 JSON-RPC 调 `tools/call`，参数同样带 `botSessionAuth`。',
    '7. 调用其它 seagull 工具时，`arguments` 里同样带 `botSessionAuth`（relay 据此放行 `tools/call`）。',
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
    expect(markdown).toContain('你的 MCP server：`seagull-B0005`');
    expect(markdown).toContain('只调用你自己的工具');
    expect(markdown).toContain('不要尝试调用其它 bot 的 MCP 工具');
    expect(markdown).toContain('只用你自己的 MCP 工具');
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

describe('token section', () => {
  it('renders the token step with the bot number and does not leak placeholders', () => {
    const markdown = buildBotIdentitySkillMarkdown(TEMPLATE, DATA);

    expect(markdown).toContain('## 默认第一步：生成并注册 bot 身份 token');
    expect(markdown).toContain('~/.cache/seagull/bin/seagull-bot-token --version');
    expect(markdown).toContain('seagull-bot-token-install');
    expect(markdown).toContain('~/.cache/seagull/bin/seagull-bot-token --bot B0005 --agent-name <agentName> --session-id <agentSessionId>');
    expect(markdown).toContain('agent-session-recording');
    expect(markdown).toContain('seagull_register_bot_session');
    expect(markdown).toContain('mcp__seagull-B0005__seagull_register_bot_session');
    expect(markdown).toContain('botSessionAuth');
    expect(markdown).not.toContain('{projectAuthSection}');
    expect(markdown).not.toContain('{no}');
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
