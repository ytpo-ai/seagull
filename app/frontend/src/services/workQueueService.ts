import api from './api';

export type WorkItemType = 'requirement' | 'task';

export type WorkItemStatus =
  | 'pending'
  | 'planning'
  | 'planned'
  | 'in-progress'
  | 'awaiting-review'
  | 'blocked'
  | 'done';

export type WorkItemResolution = 'accepted' | 'rejected';

export interface WorkItemHistoryEntry {
  from: string;
  to: string;
  action: string;
  at: string;
}

export interface WorkItem {
  id: string;
  type: WorkItemType;
  parentId?: string;
  title: string;
  description: string;
  status: WorkItemStatus;
  /** done 态的子结果：accepted / rejected */
  resolution?: WorkItemResolution;
  owner?: string | null;
  history: WorkItemHistoryEntry[];
  wakeAt?: string;
  wakeEvent?: string;
  planId?: string;
  acceptedBy?: string;
  projectId?: string;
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

export const workQueueService = {
  async list(filters?: {
    type?: WorkItemType;
    status?: WorkItemStatus;
    owner?: string;
    projectId?: string;
    parentId?: string;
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
    acceptedBy?: string;
    projectId?: string;
    createdBy?: string;
    owner?: string;
  }): Promise<WorkItem> {
    const response = await api.post('/work-queue', payload);
    return response.data;
  },

  async claim(id: string, owner: string, roleTier?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/claim`, { owner, roleTier });
    return response.data;
  },

  async assign(id: string, owner: string, by?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/assign`, { owner, by });
    return response.data;
  },

  async accept(id: string, by: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/accept`, { by });
    return response.data;
  },

  async reject(id: string, by: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/reject`, { by });
    return response.data;
  },

  async continue(id: string, by?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/continue`, { by });
    return response.data;
  },

  async submit(id: string, by?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/submit`, { by });
    return response.data;
  },

  async plan(id: string, planId?: string, by?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/plan`, { planId, by });
    return response.data;
  },

  async listEvents(id: string): Promise<WorkItemEvent[]> {
    const response = await api.get(`/work-queue/${id}/events`);
    return response.data;
  },
};
