import type { WorkItemStatus, WorkItemType } from '../../../schemas/work-item.schema';

/** 领取任务端点返回（EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD §6） */
export interface TaskAcquisition {
  taskId: string;
  type: WorkItemType;
  title: string;
  description: string;
  status: WorkItemStatus;
  wakeAt?: string;
  wakeEvent?: string;
}

/** claim 结果（对齐 tirith / agent-queue，EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD §2.3） */
export interface ClaimResult {
  outcome: 'claim_granted' | 'claim_refused' | 'claim_waited';
  lease?: { expiresAt: string; ttlSecs: number };
  currentOwner?: string;
  reason?: string;
}
