/**
 * 紧凑「身份内核」渲染器（G0-①）。
 *
 * 身份 memo 内容（Agent Profile / 技能矩阵 / 能力域 / 工作风格，见 identity-aggregation.service.ts）
 * 与 systemPrompt / guideline / toolset 高度重复，此前被整体「暂停注入」以省 token。
 * 本渲染器只提取「我是谁 / 角色 / 描述 / 能力域 / 模型能力 / 工作风格」，显式剔除技能矩阵表、
 * 工具集 ID 列表、系统提示词摘要、元信息等冗余段落，产出 ≤400 tok 的紧凑内核。
 */

export type IdentityMemoInput = Array<{
  id?: string;
  title?: string;
  content?: string;
  version?: number;
  payload?: { topic?: string };
}>;

export interface IdentityKernel {
  content: string;
  version: number;
}

/** 从「**标签**：值」样式的 Markdown 行里抽取值（仅匹配行首到行尾，不跨行） */
function pickLabel(raw: string, label: string): string {
  const match = raw.match(new RegExp(`\\*\\*${escapeRegex(label)}\\*\\*[：:]\\s*(.+)`));
  return match ? String(match[1]).trim() : '';
}

/** 从「- 标签：数字/100」样式的工作风格行里抽取分值 */
function pickScore(raw: string, label: string): string {
  const match = raw.match(new RegExp(`[-*]\\s*${escapeRegex(label)}[：:]\\s*(\\d+)/100`));
  return match ? String(match[1]).trim() : '';
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function renderIdentityKernel(identityMemos: IdentityMemoInput | undefined | null): IdentityKernel | null {
  const memo = (identityMemos || []).find((item) => String(item?.content || '').trim());
  if (!memo) return null;

  const raw = String(memo.content || '');
  const version = Number.isFinite(Number(memo.version)) ? Number(memo.version) : 1;

  const name = pickLabel(raw, 'Agent 名称');
  const roleId = pickLabel(raw, '角色ID');
  const description = pickLabel(raw, '描述');
  const domains = pickLabel(raw, '主要领域');
  const modelCapabilities = pickLabel(raw, '模型能力');

  const workEthic = pickScore(raw, '工作伦理');
  const creativity = pickScore(raw, '创造力');
  const leadership = pickScore(raw, '领导力');
  const teamwork = pickScore(raw, '团队协作');
  const learning = pickScore(raw, '学习能力');

  const lines: string[] = [`[记忆·身份内核 v${version}]`];

  const identityParts: string[] = [];
  if (name) identityParts.push(`我是 ${name}`);
  if (roleId) identityParts.push(`角色 ${roleId}`);
  if (description) identityParts.push(description);
  if (identityParts.length) lines.push(identityParts.join('，'));

  if (domains) lines.push(`能力域：${domains}`);
  if (modelCapabilities) lines.push(`模型能力：${modelCapabilities}`);

  const style = [
    workEthic && `工作伦理 ${workEthic}`,
    creativity && `创造力 ${creativity}`,
    leadership && `领导力 ${leadership}`,
    teamwork && `团队协作 ${teamwork}`,
    learning && `学习能力 ${learning}`,
  ]
    .filter(Boolean)
    .join('、');
  if (style) lines.push(`工作风格：${style}`);

  // 只提取到标题行（没有任何有效字段）时视为无内核
  if (lines.length <= 1) return null;

  return { content: lines.join('\n'), version };
}
