import type {
  WorkItemStatus,
  WorkItemType,
} from '../../../schemas/work-item.schema';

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
  /** 负责人（人类员工） */
  assignee?: string;
  projectId?: string;
  wakeAt?: string;
  wakeEvent?: string;
  /** 创建者（写 history created 的 from） */
  createdBy?: string;
  /** 执行者：创建时指定则直接分配，任务状态设为 in-progress */
  executorId?: string;
  /** 优先级：low / medium / high */
  priority?: string;
  /** 截止时间（ISO） */
  dueAt?: string;
  /** 标签 */
  tags?: string[];
}

/** 编辑条目元信息（REQ-007）：不改变 status/executorId。 */
export interface UpdateWorkItemInput {
  title: string;
  description?: string;
  projectId?: string | null;
  assignee?: string | null;
  priority?: string | null;
  dueAt?: string | null;
  tags?: string[] | null;
}

export interface ListWorkItemsFilter {
  type?: WorkItemType;
  status?: WorkItemStatus;
  executorId?: string;
  projectId?: string;
  parentId?: string;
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
 * 需求: pending → planning → planned → done；
 * 任务: pending → in-progress → awaiting-review → done（accept/reject）｜ in-progress（continue）。
 */
export const WORK_ITEM_TRANSITIONS: Record<WorkItemStatus, WorkItemStatus[]> = {
  pending: ['planning', 'in-progress', 'blocked', 'cancelled'],
  planning: ['planned', 'pending', 'blocked', 'cancelled'],
  planned: ['planning', 'done', 'blocked', 'cancelled'],
  'in-progress': ['awaiting-review', 'pending', 'blocked', 'cancelled'],
  'awaiting-review': ['done', 'in-progress', 'blocked', 'cancelled'],
  blocked: ['pending', 'planning', 'in-progress', 'awaiting-review', 'cancelled'],
  done: [],
  cancelled: [],
};

/** 领取的职级门槛：需求由经理层/高管领（规划），任务由执行层/经理层/高管领（执行）；实习生只领任务 */
export function canClaim(type: WorkItemType, roleTier?: string): boolean {
  const tier = String(roleTier || '').trim().toLowerCase();
  if (type === 'requirement') {
    return tier === 'manager' || tier === 'core_kernel';
  }
  return tier === 'executor' || tier === 'manager' || tier === 'core_kernel';
}

/** claim 后的目标状态：需求 → planning（规划中），任务 → in-progress（执行中） */
export function claimTargetStatus(type: WorkItemType): WorkItemStatus {
  return type === 'requirement' ? 'planning' : 'in-progress';
}
