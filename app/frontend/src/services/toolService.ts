import api from './api';
import { Tool, ToolExecution } from '../types';

export interface ToolRegistryQuery {
  provider?: string;
  toolkitId?: string;
  namespace?: string;
}

export interface ToolExecutionPageQuery {
  page?: number;
  pageSize?: number;
  sort?: string;
  status?: string;
  agentId?: string;
  toolId?: string;
  from?: string;
  to?: string;
}

export interface ToolExecutionPageItem {
  id: string;
  toolId: string;
  toolName?: string;
  agentId: string;
  agentName?: string;
  taskId?: string;
  status: 'pending' | 'executing' | 'completed' | 'failed';
  parameters?: any;
  result?: any;
  error?: string;
  executionTime?: number;
  tokenCost?: number;
  timestamp: string | Date;
}

export interface ToolExecutionPageResponse {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: ToolExecutionPageItem[];
}

export interface ToolExecutionSummary {
  totalExecutions: number;
  successRate: number;
  last24hCount: number;
  perTool: Array<{
    toolId: string;
    count: number;
    successCount: number;
    successRate: number;
    lastExecutedAt?: string | Date;
  }>;
}

export const toolService = {
  // 获取所有工具
  async getTools(): Promise<Tool[]> {
    const response = await api.get('/tools');
    return response.data;
  },

  async getToolRegistry(query?: ToolRegistryQuery): Promise<Tool[]> {
    const params = new URLSearchParams();
    if (query?.provider) params.append('provider', query.provider);
    if (query?.toolkitId) params.append('toolkitId', query.toolkitId);
    if (query?.namespace) params.append('namespace', query.namespace);
    const suffix = params.toString() ? `?${params.toString()}` : '';
    const response = await api.get(`/tools/registry${suffix}`);
    return response.data;
  },

  // 获取单个工具
  async getTool(id: string): Promise<Tool> {
    const response = await api.get(`/tools/${id}`);
    return response.data;
  },

  // 创建工具
  async createTool(toolData: Omit<Tool, 'id' | 'createdAt' | 'updatedAt'>): Promise<Tool> {
    const response = await api.post('/tools', toolData);
    return response.data;
  },

  // 更新工具
  async updateTool(id: string, updates: Partial<Tool>): Promise<Tool> {
    const response = await api.put(`/tools/${id}`, updates);
    return response.data;
  },

  // 弃用工具
  async deprecateTool(id: string): Promise<Tool> {
    const response = await api.put(`/tools/${id}`, {
      status: 'deprecated',
      enabled: false,
    });
    return response.data;
  },

  // 删除工具
  async deleteTool(id: string): Promise<boolean> {
    await api.delete(`/tools/${id}`);
    return true;
  },

  // 执行工具
  async executeTool(toolId: string, agentId: string, parameters: any, taskId?: string): Promise<ToolExecution> {
    const response = await api.post(`/tools/${toolId}/execute`, {
      agentId,
      parameters,
      taskId
    });
    return response.data;
  },

  // 获取工具执行历史
  async getToolExecutions(agentId?: string, toolId?: string): Promise<ToolExecution[]> {
    const params = new URLSearchParams();
    if (agentId) params.append('agentId', agentId);
    if (toolId) params.append('toolId', toolId);
    
    const response = await api.get(`/tools/executions/history?${params}`);
    return response.data;
  },

  // 获取工具执行历史（分页 + 筛选 + 排序，富化 toolName/agentName）
  async getToolExecutionsPage(query: ToolExecutionPageQuery = {}): Promise<ToolExecutionPageResponse> {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => {
      if (value === undefined || value === null || value === '') return;
      params.append(key, String(value));
    });
    const suffix = params.toString() ? `?${params.toString()}` : '';
    const response = await api.get(`/tools/executions${suffix}`);
    return response.data;
  },

  // 获取工具执行聚合摘要（总执行次数/成功率/24h 调用/per-tool 摘要）
  async getToolExecutionSummary(): Promise<ToolExecutionSummary> {
    const response = await api.get('/tools/executions/summary');
    return response.data;
  },

  // 获取工具执行统计
  async getToolExecutionStats(): Promise<any> {
    const response = await api.get('/tools/executions/stats');
    return response.data;
  }
};
