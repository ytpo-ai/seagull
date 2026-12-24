import api from './api';

export type WorkItemType = 'requirement' | 'task';

export type WorkItemStatus =
  | 'pending'
  | 'in-progress'
  | 'bot-completed'
  | 'awaiting-review'
  | 'done'
  | 'cancelled';

export type WorkItemResolution = 'accepted' | 'rejected';

export interface WorkItemHistoryEntry {
  from: string;
  to: string;
  action: string;
  at: string;
  reason?: string;
  /** 该次操作后的条目状态（REQ-0263；旧数据可能缺失） */
  status?: WorkItemStatus;
  /** 审计字段：触发源 / 触发人类型 / 触发人 ID / 流转备注 */
  source?: string;
  actorType?: string;
  actorId?: string;
  note?: string;
}

export interface WorkItem {
  id: string;
  type: WorkItemType;
  /** 人类可读编号（仅 task，REQ-0255）：`<项目slug>-<1位字母><4位数字>` */
  number?: string;
  parentId?: string;
  title: string;
  description: string;
  status: WorkItemStatus;
  /** done 态的子结果：accepted / rejected */
  resolution?: WorkItemResolution;
  /** 阻塞标志（方案 A）：叠加在 status 之上 */
  isBlocked?: boolean;
  /** 阻塞原因 */
  blockReason?: string;
  executorId?: string | null;
  history: WorkItemHistoryEntry[];
  wakeAt?: string;
  wakeEvent?: string;
  planId?: string;
  assignee?: string;
  projectId?: string;
  priority?: string;
  dueAt?: string;
  tags?: string[];
  /** 关联的 skill ID 列表 */
  skills?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkItemListResponse {
  items: WorkItem[];
  total: number;
  page: number;
  pageSize: number;
}

/** 任务关联的 agent 工具回传事件（REQ-002） */
export interface WorkItemEvent {
  eventId: string;
  sessionId: string;
  agentId: string;
  type: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

/** 任务执行会话（REQ-0263，connector_session，scenario=task-execution） */
export interface TaskSession {
  sessionId: string;
  agentId: string;
  status: string;
  createdAt?: string;
  updatedAt?: string;
}

export const workQueueService = {
  async list(filters?: {
    type?: WorkItemType;
    status?: WorkItemStatus;
    executorId?: string;
    projectId?: string;
    parentId?: string;
    unassigned?: boolean;
    search?: string;
    sortBy?: string;
    sortDir?: string;
    page?: number;
    pageSize?: number;
  }): Promise<WorkItemListResponse> {
    const response = await api.get('/work-queue', { params: filters });
    return response.data;
  },

  async get(id: string): Promise<WorkItem> {
    const response = await api.get(`/work-queue/${id}`);
    return response.data;
  },

  async create(payload: {
    type: WorkItemType;
    title: string;
    description?: string;
    parentId?: string;
    planId?: string;
    assignee?: string;
    projectId?: string;
    createdBy?: string;
    executorId?: string;
    priority?: string;
    dueAt?: string;
    tags?: string[];
    skills?: string[];
  }): Promise<WorkItem> {
    const response = await api.post('/work-queue', payload);
    return response.data;
  },

  async claim(id: string, executorId: string, roleTier?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/claim`, { executorId, roleTier });
    return response.data;
  },

  async assign(id: string, executorId: string, by?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/assign`, { executorId, by });
    return response.data;
  },

  async run(id: string, executorId: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/run`, { executorId });
    return response.data;
  },

  async handoff(id: string, from: string, to: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/handoff`, { from, to });
    return response.data;
  },

  async accept(id: string, by: string, reason?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/accept`, { by, reason });
    return response.data;
  },

  async reject(id: string, by: string, reason?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/reject`, { by, reason });
    return response.data;
  },

  async block(id: string, by?: string, reason?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/block`, { by, reason });
    return response.data;
  },

  async unblock(id: string, by?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/unblock`, { by });
    return response.data;
  },

  async continue(id: string, by?: string, reason?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/continue`, { by, reason });
    return response.data;
  },

  async submit(id: string, by?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/submit`, { by });
    return response.data;
  },

  async update(id: string, payload: {
    title: string;
    description?: string;
    projectId?: string | null;
    assignee?: string | null;
    priority?: string | null;
    dueAt?: string | null;
    tags?: string[] | null;
    skills?: string[] | null;
  }): Promise<WorkItem> {
    const response = await api.patch(`/work-queue/${id}`, payload);
    return response.data;
  },

  async cancel(id: string, by?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/cancel`, { by });
    return response.data;
  },

  async listEvents(id: string): Promise<WorkItemEvent[]> {
    const response = await api.get(`/work-queue/${id}/events`);
    return response.data;
  },

  async listSessions(id: string): Promise<TaskSession[]> {
    const response = await api.get(`/work-queue/${id}/sessions`);
    return response.data;
  },
};
