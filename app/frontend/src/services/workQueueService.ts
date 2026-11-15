import api from './api';

export type WorkItemType = 'requirement' | 'task';

export type WorkItemStatus =
  | 'pending'
  | 'planning'
  | 'planned'
  | 'in-progress'
  | 'awaiting-review'
  | 'accepted'
  | 'rejected'
  | 'blocked'
  | 'done';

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

  async submit(id: string, by?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/submit`, { by });
    return response.data;
  },

  async plan(id: string, planId?: string, by?: string): Promise<WorkItem> {
    const response = await api.post(`/work-queue/${id}/plan`, { planId, by });
    return response.data;
  },
};
