import type {
  WorkItemActorType,
  WorkItemHistorySource,
  WorkItemStatus,
  WorkItemType,
} from '../../../schemas/work-item.schema';

/**
 * 状态流转审计上下文（REQ-0256）：每次切换落「触发源 + 触发人/bot ID」。
 * 人接口触发 = human-api + 触发人 ID；bot 经 MCP 触发 = bot-mcp + bot ID；系统自动 = system。
 */
export interface WorkItemAudit {
  source: WorkItemHistorySource;
  actorType: WorkItemActorType;
  actorId?: string;
}

/** 领取/指派时的调用方角色上下文（用于职级衔接 D-005/D-032） */
export interface ClaimContext {
  /** 领取的执行者（agent seat / 人类） */
  executorId: string;
  /** 4 级能力模型：core_kernel / manager / executor / intern */
  roleTier?: string;
}

export interface CreateWorkItemInput {
  type: WorkItemType;
  title: string;
  description?: string;
  parentId?: string;
  planId?: string;
  /** 任务分组标识：同组串行执行（开发任务填 planNo；兼容非开发任务分组）。 */
  groupSlug?: string;
  /** 负责人（人类员工） */
  assignee?: string;
  projectId?: string;
  wakeAt?: string;
  wakeEvent?: string;
  /** 创建者（旧接口兼容字段；写 history created 的 actorId 口径） */
  createdBy?: string;
  /** 执行者：创建时指定则直接分配，任务状态设为 in-progress */
  executorId?: string;
  /** 优先级：low / medium / high */
  priority?: string;
  /** 截止时间（ISO） */
  dueAt?: string;
  /** 标签 */
  tags?: string[];
  /** 关联的 skill ID 列表 */
  skills?: string[];
  /** 创建动作的审计上下文（REQ-0256）：缺省 human-api + createdBy */
  audit?: WorkItemAudit;
}

/** 编辑条目元信息（REQ-007）：不改变 status/executorId。 */
export interface UpdateWorkItemInput {
  title: string;
  description?: string;
  projectId?: string | null;
  assignee?: string | null;
  groupSlug?: string | null;
  priority?: string | null;
  dueAt?: string | null;
  tags?: string[] | null;
  /** 关联的 skill ID 列表；传 null 清空 */
  skills?: string[] | null;
}

export interface ListWorkItemsFilter {
  type?: WorkItemType;
  status?: WorkItemStatus;
  executorId?: string;
  assignee?: string;
  projectId?: string;
  parentId?: string;
  /** 是否未分配（任务池）：true=仅未分配任务（type=task 且 assignee/executorId 均空）；false=排除未分配任务 */
  unassigned?: boolean;
  /** 标题模糊搜索 */
  search?: string;
  /** 排序字段：createdAt | updatedAt */
  sortBy?: string;
  /** 排序方向：asc | desc */
  sortDir?: string;
  page?: number;
  pageSize?: number;
}

/**
 * 状态机合法迁移（ENUMS_AND_STATES.md §12）。
 * 需求与任务统一：pending → in-progress → bot-completed → awaiting-review → done（accept/reject）｜ in-progress（continue / 重新执行）；cancelled 软删除终态。
 * blocked 已移出 status（isBlocked 标志），不再参与状态迁移。
 * submit 严格：仅 bot-completed → awaiting-review（先 bot 完成再提交）。
 */
export const WORK_ITEM_TRANSITIONS: Record<WorkItemStatus, WorkItemStatus[]> = {
  pending: ['in-progress', 'cancelled'],
  'in-progress': ['bot-completed', 'pending', 'cancelled'],
  'bot-completed': ['awaiting-review', 'in-progress', 'cancelled'],
  'awaiting-review': ['done', 'in-progress', 'cancelled'],
  done: [],
  cancelled: [],
};

/** 领取的职级门槛：需求由经理层/高管领（负责拆解），任务由执行层/经理层/高管领（执行）；实习生只领任务 */
export function canClaim(type: WorkItemType, roleTier?: string): boolean {
  const tier = String(roleTier || '').trim().toLowerCase();
  if (type === 'requirement') {
    return tier === 'manager' || tier === 'core_kernel';
  }
  return tier === 'executor' || tier === 'manager' || tier === 'core_kernel';
}

/** claim 后的目标状态：统一 in-progress（执行中）。 */
export function claimTargetStatus(): WorkItemStatus {
  return 'in-progress';
}
