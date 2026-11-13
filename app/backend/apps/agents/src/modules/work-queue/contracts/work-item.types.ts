import type {
  WorkItemStatus,
  WorkItemType,
} from '../../../schemas/work-item.schema';

/** 领取/指派时的调用方角色上下文（用于职级衔接 D-005/D-032） */
export interface ClaimContext {
  owner: string;
  /** 4 级能力模型：core_kernel / manager / executor / intern */
  roleTier?: string;
}

export interface CreateWorkItemInput {
  type: WorkItemType;
  title: string;
  description?: string;
  parentId?: string;
  planId?: string;
  acceptedBy?: string;
  projectId?: string;
  wakeAt?: string;
  wakeEvent?: string;
  /** 创建者（写 history created 的 from） */
  createdBy?: string;
}

export interface ListWorkItemsFilter {
  type?: WorkItemType;
  status?: WorkItemStatus;
  owner?: string;
  projectId?: string;
  parentId?: string;
  page?: number;
  pageSize?: number;
}

/**
 * 状态机合法迁移（WORK_QUEUE.MD §4）。
 * 需求: pending → planning → planned → done；任务: pending → in-progress → awaiting-review → accepted / rejected → in-progress。
 */
export const WORK_ITEM_TRANSITIONS: Record<WorkItemStatus, WorkItemStatus[]> = {
  pending: ['planning', 'in-progress', 'blocked'],
  planning: ['planned', 'pending', 'blocked'],
  planned: ['planning', 'done', 'blocked'],
  'in-progress': ['awaiting-review', 'pending', 'blocked'],
  'awaiting-review': ['accepted', 'rejected', 'blocked'],
  accepted: [],
  rejected: ['in-progress', 'blocked'],
  blocked: ['pending', 'planning', 'in-progress', 'awaiting-review'],
  done: [],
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

/** 带租约的 claim 结果（EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD §2.3，对齐 tirith / agent-queue） */
export type ClaimOutcome = 'claim_granted' | 'claim_refused' | 'claim_waited';

export interface ClaimLease {
  expiresAt: string;
  ttlSecs: number;
}

export interface ClaimLeaseResult {
  outcome: ClaimOutcome;
  lease?: ClaimLease;
  /** claim_refused 时返回当前持有者 */
  currentOwner?: string;
  reason?: string;
}
