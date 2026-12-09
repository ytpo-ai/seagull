/**
 * 每 bot 身份 skill（`bot-{no}`，展示名 `Bot-{no}`）渲染工具：把带占位符的模板按 bot 数据实例化。
 * 占位符：`{no}` `{noLower}` `{name}` `{roleCode}` `{projectId}` `{projectSlug}` `{tools}` `{skills}` `{skillName}`。
 */

import { createHash } from 'node:crypto';

/** bot 身份渲染所需的 bot 数据快照。 */
export interface BotIdentityData {
  /** 工号，如 B0004。 */
  no: string;
  /** 小写工号（如 b0004），用于 `bot-{noLower}` 形式的 skill 名。 */
  noLower?: string;
  /** 显示名。 */
  name: string;
  /** 角色 code。 */
  roleCode?: string;
  /** 所属项目 id；空 = 全局 bot。 */
  projectId?: string;
  /** 所属项目 slug（对外部署用，避免暴露内部项目 id）；空 = 全局 bot。 */
  projectSlug?: string;
  /** 工具 id 列表。 */
  tools?: string[];
  /** 技能名/slug 列表。 */
  skills?: string[];
  /** 渲染后的 skill name（小写）；缺省由 `no` 推导。 */
  skillName?: string;
}

/** 身份模板中参与渲染的 frontmatter 字段 + 正文。 */
export interface BotIdentityTemplate {
  name?: string;
  description?: string;
  category?: string;
  tags?: string[];
  content?: string;
}

/** bot 身份 skill 的展示名：`bot-{no}`（如 bot-b0004），与 slug/目录一致。 */
export function botIdentityDisplayName(no: string): string {
  return botIdentitySlug(no);
}

/**
 * bot 身份 skill 的 slug / 目录名 / 执行器 skill name：`bot-{no}`（如 bot-b0004）。
 * DSH 只接受小写 kebab-case，opencode 的 skill ID 也由目录名决定。
 */
export function botIdentitySlug(no: string): string {
  return `bot-${String(no || '').trim().toLowerCase()}`;
}

/** @deprecated 与 {@link botIdentitySlug} 相同；保留给 `bot.show` 的 `skillName` 字段。 */
export function botIdentitySkillName(no: string): string {
  return botIdentitySlug(no);
}

/** 把模板正文按 bot 数据渲染（替换占位符）。 */
export function renderBotIdentityMarkdown(template: string, data: BotIdentityData): string {
  return renderPlaceholders(String(template || ''), data).trim();
}

/**
 * 生成可被执行器直接落盘的完整身份 skill markdown：frontmatter + 正文。
 *
 * - `name` 固定为小写 `bot-{no}`（DSH 命名规则），标题/描述仍保留 `Bot-{no}` 展示；
 * - 描述/分类/tags 从模板 frontmatter 继承并做占位符替换；
 * - 其余模板 frontmatter（`deployToExecutor` / `perBotIdentity` / `status` 等）不写入实例。
 */
export function buildBotIdentitySkillMarkdown(
  template: BotIdentityTemplate,
  data: BotIdentityData,
): string {
  const no = String(data.no || '').trim();
  const skillName = botIdentitySkillName(no);
  const displayName = botIdentityDisplayName(no);
  const renderData: BotIdentityData = { ...data, skillName, noLower: no.toLowerCase() };
  const body = renderPlaceholders(String(template.content || ''), renderData).trim();
  const description = renderPlaceholders(
    String(
      template.description
        || `${displayName}（${String(data.name || '').trim()}）身份与工作入口：我是谁、有哪些工具/技能、场景路由、如何自我更新。`,
    ),
    renderData,
  ).trim();
  const category = String(template.category || '').trim() || 'rd-worker';
  const tags = (Array.isArray(template.tags) ? template.tags : [])
    .map((tag) => String(tag || '').trim())
    .filter(Boolean);
  const effectiveTags = tags.length ? tags : ['seagull', 'bot-identity', 'per-bot'];
  return [
    '---',
    `name: ${yamlScalar(skillName)}`,
    `description: ${yamlScalar(description)}`,
    `category: ${yamlScalar(category)}`,
    'tags:',
    ...effectiveTags.map((tag) => `  - ${yamlScalar(tag)}`),
    '---',
    '',
    body,
    '',
  ].join('\n');
}

/** 身份 skill 完整 markdown 的 sha256（供部署清单去重/校验）。 */
export function botIdentityContentHash(markdown: string): string {
  return createHash('sha256').update(String(markdown || ''), 'utf8').digest('hex');
}

/** 渲染占位符；`{skillName}` 缺省按 `no` 推导。 */
function renderPlaceholders(template: string, data: BotIdentityData): string {
  const list = (items?: string[]): string =>
    (Array.isArray(items) ? items.map((item) => String(item || '').trim()).filter(Boolean) : []).join(', ');
  const no = String(data.no || '').trim();
  const skillName = String(data.skillName || '').trim() || botIdentitySkillName(no);
  const noLower = String(data.noLower || '').trim() || no.toLowerCase();
  return String(template || '')
    .replace(/\{noLower\}/g, noLower)
    .replace(/\{no\}/g, no)
    .replace(/\{name\}/g, String(data.name || '').trim())
    .replace(/\{roleCode\}/g, String(data.roleCode || '').trim() || '—')
    .replace(/\{projectId\}/g, String(data.projectId || '').trim() || '（全局，未绑定项目）')
    .replace(/\{projectSlug\}/g, String(data.projectSlug || '').trim() || '（全局，未绑定项目）')
    .replace(/\{tools\}/g, list(data.tools) || '（无）')
    .replace(/\{skills\}/g, list(data.skills) || '（无）')
    .replace(/\{skillName\}/g, skillName);
}

/** YAML 标量：安全字符直接输出，其余用 JSON 字符串（YAML 兼容）转义。 */
function yamlScalar(value: string): string {
  const text = String(value || '').trim();
  if (text.length === 0) return '""';
  return /^[A-Za-z0-9_./-]+$/.test(text) ? text : JSON.stringify(text);
}
