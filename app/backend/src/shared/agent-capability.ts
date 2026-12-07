/**
 * Agent 能力标签集 —— 可扩充的能力标签目录（role/agent 的 `capabilities` 唯一真相源）。
 *
 * - `capabilities` 表达「这个角色/Agent 能做什么」，用中文能力描述标签，区别于 `permissions`（授权体系）。
 * - 新增能力：在此数组追加标签即可；seed 数据（app/data/seed/teams 下各 roles.json）引用对应标签。
 * - 本文件是标签的登记点与约定来源；运行时不强制校验（存量/自由标签不做拒绝），后续可按需接入表单选择器或校验。
 */
export const AGENT_CAPABILITY_TAGS = [
  // 人力资源
  '招聘管理',
  '绩效管理',
  '组织发展',
  // 个人助理
  '日程规划',
  '任务跟进',
  '沟通草拟',
  // 会议
  '会议监控',
  '会议提醒',
  '会议纪要',
  // 系统
  '系统协同',
  '流程编排',
  '平台保障',
  // 技术
  '系统架构',
  '技术规划',
  '风险评估',
  '软件架构',
  '技术架构',
  '系统安全',
  '软件性能控制',
  '安全风险控制',
  // 技术管理（软研 Leader）
  '产品决策',
  '方案评审',
  '核心功能开发',
  // 产品
  '产品规划',
  '路线图管理',
  '跨团队协同',
  // 工程
  '前端实现',
  '后端实现',
  '联调测试',
  // 运维
  '部署发布',
  '监控告警',
  '故障应急',
  // 数据
  '数据分析',
  '洞察提炼',
  '报告输出',
  // 营销
  '活动策划',
  '品牌传播',
  '增长转化',
] as const;

export type AgentCapabilityTag = (typeof AGENT_CAPABILITY_TAGS)[number];

/** 判断是否为已登记的能力标签（供表单/校验复用，未来可接入）。 */
export function isAgentCapabilityTag(value: unknown): value is AgentCapabilityTag {
  return typeof value === 'string' && (AGENT_CAPABILITY_TAGS as readonly string[]).includes(value);
}
