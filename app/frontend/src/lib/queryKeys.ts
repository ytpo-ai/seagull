import type { QueryClient } from 'react-query';

/**
 * 域分层查询 key 常量（PLAN-0305）。
 *
 * 约定：域前缀 = key 首段。react-query v3 的 invalidateQueries(prefix) 按 key 前缀匹配，
 * 因此同一资源域的全部查询都归到同一首段（字符串或数组），由资源域失效工具一次覆盖，
 * 从机制上避免「写操作后漏失效」。
 */
export const queryKeys = {
  providers: {
    all: 'providers',
    paged: (params: unknown[]) => ['providers', 'paged', ...params],
    active: ['providers', 'active'],
    presets: ['providers', 'presets'],
    internalChannels: ['providers', 'internal-channels'],
  },
  models: {
    available: 'models',
    search: (params: unknown[]) => ['models', 'search', ...params],
    providers: (family?: unknown) => ['models', 'providers', family],
    families: ['models', 'families'],
    whitelist: ['models', 'whitelist'],
    accessedCount: ['models', 'accessed-count'],
    byIds: (ids: unknown) => ['models', 'by-ids', ids],
    deprecated: ['models', 'deprecated'],
  },
  tools: {
    all: 'tools',
    registry: ['tools', 'registry'],
    execSummary: ['tools', 'exec-summary'],
    detail: (toolKey: unknown) => ['tools', 'detail', toolKey],
  },
  skills: {
    paged: (params: unknown[]) => ['skills', 'paged', ...params],
    pagedBase: ['skills', 'paged'],
    all: ['skills', 'all'],
    active: ['skills', 'active'],
    allAgents: ['skills', 'all-agents'],
    detail: (id: unknown) => ['skills', 'detail', id],
  },
  agents: {
    all: 'agents',
    paged: (params: unknown[]) => ['agents', 'paged', ...params],
    detail: (id: unknown) => ['agents', 'detail', id],
    handoverCandidates: ['agents', 'handover-candidates'],
    handovers: (id: unknown) => ['agents', 'handovers', id],
    logs: (agentId: unknown, filters: unknown) => ['agents', 'logs', agentId, filters],
    runtimeRun: (runId: unknown) => ['agents', 'runtime-run', runId],
    sessions: (agentId: unknown, keyword: unknown, page: unknown, source: unknown) => [
      'agents',
      'sessions',
      agentId,
      keyword,
      page,
      source,
    ],
    sessionDetail: (sessionId: unknown) => ['agents', 'session-detail', sessionId],
  },
  roles: {
    all: ['roles', 'all'],
    hr: ['roles', 'hr'],
    toolPermissionSets: ['roles', 'tool-permission-sets'],
  },
  employees: {
    all: 'employees',
    organization: ['employees', 'organization'],
    human: ['employees', 'human'],
    assistantTemplateResolve: (positionId?: unknown) => ['employees', 'assistant-template-resolve', positionId],
    assistantTemplates: ['employees', 'assistant-templates'],
  },
  departments: {
    all: 'departments',
  },
  positions: {
    all: 'positions',
  },
  invitations: {
    all: 'invitations',
    stats: ['invitations', 'stats'],
  },
  projects: {
    all: 'projects',
    detail: (id: unknown) => ['projects', 'detail', id],
    apiKeys: (id: unknown) => ['projects', 'api-keys', id],
    agents: (id: unknown) => ['projects', 'agents', id],
    members: (id: unknown) => ['projects', 'members', id],
    availableAgents: (id: unknown) => ['projects', 'available-agents', id],
  },
  apiKeys: {
    all: 'api-keys',
    stats: ['api-keys', 'stats'],
  },
  dashboard: {
    all: 'dashboard',
    agents: ['dashboard', 'agents'],
    projects: ['dashboard', 'projects'],
    overview: ['dashboard', 'overview'],
    checkins: ['dashboard', 'checkins'],
  },
  hr: {
    all: 'hr',
    teamHealth: ['hr', 'team-health'],
    lowPerformers: ['hr', 'low-performers'],
    hiringRecommendations: ['hr', 'hiring-recommendations'],
    evaluations: ['hr', 'evaluations'],
  },
  auth: {
    currentUser: 'current-user',
  },
  connector: {
    claims: ['connector', 'claims'],
    clients: ['connector', 'clients'],
  },
  workQueue: {
    all: 'work-queue',
    board: (params: unknown[]) => ['work-queue', 'board', ...params],
    list: (params: unknown) => ['work-queue', params],
    children: (id: unknown) => ['work-queue', 'children', id],
    detail: (id: unknown) => ['work-queue', 'detail', id],
  },
  prompts: {
    all: 'prompts',
    filters: ['prompts', 'filters'],
    categoryScope: (category: unknown) => ['prompts', 'templates', 'category-scope', category],
    templates: (params: unknown[]) => ['prompts', 'templates', ...params],
    detail: (id: unknown) => ['prompts', 'detail', id],
    versions: (scene: unknown, role: unknown) => ['prompts', 'versions', scene, role],
    audits: (scene?: unknown, role?: unknown) => ['prompts', 'audits', scene, role],
  },
  memos: {
    all: 'memos',
    paged: (params: unknown[]) => ['memos', 'paged', ...params],
    monitorDocs: (agentId: unknown) => ['memos', 'monitor-docs', agentId],
    aggregationStatus: (agentId: unknown) => ['memos', 'aggregation-status', agentId],
    agentBase: (agentId: unknown) => ['memos', 'agent', agentId],
    agentDetail: (agentId: unknown, search: unknown, page: unknown, category: unknown) => [
      'memos',
      'agent',
      agentId,
      search,
      page,
      category,
    ],
  },
  messageCenter: {
    all: 'message-center',
    agents: ['message-center', 'agents'],
    eventDefinitions: (keyword: unknown) => ['message-center', 'event-definitions', keyword],
    pageSystem: (params: unknown) => ['message-center', 'page-system', params],
    pageInner: (params: unknown) => ['message-center', 'page-inner', params],
    page: ['message-center', 'page'],
    subscriptions: (agentId: unknown) => ['message-center', 'subscriptions', agentId],
    unreadCount: ['message-center', 'unread-count'],
  },
  scheduler: {
    all: 'scheduler',
    assignableAgents: ['scheduler', 'assignable-agents'],
    schedules: ['scheduler', 'schedules'],
    schedule: (id: unknown) => ['scheduler', 'schedule', id],
    scheduleHistory: (id: unknown, limit: unknown) => ['scheduler', 'schedule-history', id, limit],
  },
  usage: {
    all: 'usage',
    overview: (period: unknown) => ['usage', 'overview', period],
    dailyTrend: (from: unknown, to: unknown) => ['usage', 'daily-trend', from, to],
    byAgent: (from: unknown, to: unknown) => ['usage', 'by-agent', from, to],
    byModel: (from: unknown, to: unknown) => ['usage', 'by-model', from, to],
    pricingStatus: ['usage', 'pricing-status'],
  },
  logs: {
    all: 'logs',
    llmOptions: (kind: unknown) => ['logs', 'llm-options', kind],
    llm: (query: unknown) => ['logs', 'llm', query],
    toolCallOptions: (kind: unknown) => ['logs', 'tool-call-options', kind],
    toolExecutions: (query: unknown) => ['logs', 'tool-executions', query],
    operations: (filters: unknown) => ['logs', 'operations', filters],
  },
  rocks: {
    all: 'rocks',
    list: (params: unknown) => ['rocks', 'list', params],
    options: ['rocks', 'options'],
    detail: (id: unknown) => ['rocks', 'detail', id],
  },
  mcp: {
    all: 'mcp',
    servers: ['mcp', 'servers'],
    tools: (serverId: unknown) => ['mcp', 'tools', serverId],
  },
  settings: {
    all: 'settings',
    system: ['settings', 'system'],
  },
  meetings: {
    all: 'meetings',
    stats: ['meetings', 'stats'],
    detail: (id: unknown) => ['meetings', 'detail', id],
    agentStates: (meetingId: unknown) => ['meetings', 'agent-states', meetingId],
  },
} as const;

/** 渠道变更影响内部渠道筛选、已接入模型统计与 bot 编辑渠道下拉。 */
export function invalidateProviders(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.providers.all),
    qc.invalidateQueries('models'),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** 模型变更影响可用模型、模型搜索/系列/白名单、已接入模型统计。 */
export function invalidateModels(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries('models'),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** 工具变更影响 bot 编辑工具列表与工具注册表。 */
export function invalidateTools(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries('tools'),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** Skill 变更影响列表、详情、绑定关系与 bot 编辑技能下拉。 */
export function invalidateSkills(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries('skills'),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** Agent 变更影响列表、详情、交接候选与 HR 看板。 */
export function invalidateAgents(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries('agents'),
    qc.invalidateQueries(queryKeys.hr.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** 角色变更连带角色下拉、工具权限集与 HR 看板。 */
export function invalidateRoles(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries('roles'),
    qc.invalidateQueries(queryKeys.hr.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** 员工变更影响组织树、人类成员下拉与 HR 看板。 */
export function invalidateEmployees(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries('employees'),
    qc.invalidateQueries(queryKeys.hr.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

export function invalidateDepartments(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.departments.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

export function invalidatePositions(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.positions.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

export function invalidateInvitations(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.invitations.all),
    qc.invalidateQueries(queryKeys.invitations.stats),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** 项目变更影响项目列表、详情、成员、API Key 与仪表盘。 */
export function invalidateProjects(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries('projects'),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** API Key 变更影响全局 API Key 列表/统计及项目级 API Key。 */
export function invalidateApiKeys(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.apiKeys.all),
    qc.invalidateQueries(['projects', 'api-keys']),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** HR 看板 / 考核相关查询。 */
export function invalidateHr(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.hr.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** Dashboard 查询（任意写操作后可由各域失效工具联动覆盖）。 */
export function invalidateDashboard(qc: QueryClient) {
  return qc.invalidateQueries(queryKeys.dashboard.all);
}

/** WorkQueue 域失效。 */
export function invalidateWorkQueue(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.workQueue.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** Prompt 模板域失效。 */
export function invalidatePrompts(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.prompts.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** 备忘录域失效。 */
export function invalidateMemos(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.memos.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** 消息中心域失效。 */
export function invalidateMessageCenter(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.messageCenter.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** 调度器域失效。 */
export function invalidateScheduler(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.scheduler.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** 用量与计费域失效。 */
export function invalidateUsage(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.usage.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** 会议域失效（会议列表、统计、详情、Agent 状态）。 */
export function invalidateMeetings(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.meetings.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** 日志域失效。 */
export function invalidateLogs(qc: QueryClient) {
  return qc.invalidateQueries(queryKeys.logs.all);
}

/** Rock 巡检域失效。 */
export function invalidateRocks(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.rocks.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** MCP 接入域失效（server 列表与工具预览）。 */
export function invalidateMcp(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.mcp.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** 系统设置域失效。 */
export function invalidateSettings(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries(queryKeys.settings.all),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** Connector 域失效（认领与客户端 Key）。 */
export function invalidateConnector(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries('connector'),
    qc.invalidateQueries(queryKeys.dashboard.all),
  ]).then(() => undefined);
}

/** 资源域失效命名空间（统一 `invalidate.<domain>(qc)` 调用入口）。 */
export const invalidate = {
  providers: invalidateProviders,
  models: invalidateModels,
  tools: invalidateTools,
  skills: invalidateSkills,
  agents: invalidateAgents,
  roles: invalidateRoles,
  employees: invalidateEmployees,
  departments: invalidateDepartments,
  positions: invalidatePositions,
  invitations: invalidateInvitations,
  projects: invalidateProjects,
  apiKeys: invalidateApiKeys,
  hr: invalidateHr,
  dashboard: invalidateDashboard,
  workQueue: invalidateWorkQueue,
  prompts: invalidatePrompts,
  memos: invalidateMemos,
  messageCenter: invalidateMessageCenter,
  scheduler: invalidateScheduler,
  usage: invalidateUsage,
  meetings: invalidateMeetings,
  logs: invalidateLogs,
  rocks: invalidateRocks,
  mcp: invalidateMcp,
  settings: invalidateSettings,
  connector: invalidateConnector,
};
