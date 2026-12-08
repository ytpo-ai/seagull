/**
 * 每 bot 身份 skill（`Bot-{no}`）渲染工具：把带占位符的模板按 bot 数据实例化。
 * 占位符：`{no}` `{name}` `{roleCode}` `{projectId}` `{tools}` `{skills}`。
 */

/** bot 身份渲染所需的 bot 数据快照。 */
export interface BotIdentityData {
  /** 工号，如 B0004。 */
  no: string;
  /** 显示名。 */
  name: string;
  /** 角色 code。 */
  roleCode?: string;
  /** 所属项目 id；空 = 全局 bot。 */
  projectId?: string;
  /** 工具 id 列表。 */
  tools?: string[];
  /** 技能名/slug 列表。 */
  skills?: string[];
}

/** bot 身份 skill 的 slug：`Bot-{no}`（如 Bot-B0004）。 */
export function botIdentitySlug(no: string): string {
  return `Bot-${String(no || '').trim()}`;
}

/** 把模板正文按 bot 数据渲染（替换占位符）。 */
export function renderBotIdentityMarkdown(template: string, data: BotIdentityData): string {
  const list = (items?: string[]): string =>
    (Array.isArray(items) ? items.map((i) => String(i || '').trim()).filter(Boolean) : []).join(', ');
  const no = String(data.no || '').trim();
  return String(template || '')
    .replace(/\{no\}/g, no)
    .replace(/\{name\}/g, String(data.name || '').trim())
    .replace(/\{roleCode\}/g, String(data.roleCode || '').trim() || '—')
    .replace(/\{projectId\}/g, String(data.projectId || '').trim() || '（全局，未绑定项目）')
    .replace(/\{tools\}/g, list(data.tools) || '（无）')
    .replace(/\{skills\}/g, list(data.skills) || '（无）');
}
