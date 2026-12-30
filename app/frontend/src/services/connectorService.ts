import api from '../lib/axios';

export interface ConnectorClientInfo {
  clientId: string;
  employeeId: string;
  name: string;
  keyPrefix: string;
  isActive: boolean;
  lastSeenAt?: string;
  ipAddress?: string;
  lastHeartbeatAt?: string;
  createdAt?: string;
}

/** Rock 管理列表行（管理员视图）。 */
export interface RockInfo extends ConnectorClientInfo {
  employeeName: string;
  online: boolean;
  executingTaskCount: number;
}

/** 详情抽屉中的执行中任务。 */
export interface ExecutingTask {
  sessionId: string;
  taskId?: string;
  agentBotId: string;
  agentBotName: string;
  startedAt?: string;
}

/** Rock 详情（含执行中任务明细）。 */
export interface RockDetail extends RockInfo {
  executingTasks: ExecutingTask[];
}

export interface RockListQuery {
  page?: number;
  pageSize?: number;
  q?: string;
  online?: string;
  executing?: string;
  employeeId?: string;
  sort?: string;
}

export interface RockListResult {
  items: RockInfo[];
  total: number;
  page: number;
  pageSize: number;
}

export interface RegisteredConnectorClient extends ConnectorClientInfo {
  /** 明文 key，仅生成时返回一次。 */
  key: string;
}

export type UnbindBlocker = 'creator-bound' | 'has-session-history';

export interface SeatClaimInfo {
  agentBotId: string;
  employeeId: string;
  claimedAt: string;
  /** 绑定来源：creator=创建者默认绑定 / claim=普通认领 */
  boundBy?: 'creator' | 'claim';
  /** 是否可解绑（后端派生） */
  canUnbind?: boolean;
  /** 不可解绑原因列表 */
  unbindBlockers?: UnbindBlocker[];
  name?: string;
  no?: string;
  role?: string;
  projectId?: string;
}

/** One employee-visible execution bot for the task-assignment picker. */
export interface VisibleBotInfo {
  agentBotId: string;
  name?: string;
  role?: string;
  source: 'assistant' | 'claimed';
}

export interface ClaimContext {
  claims: SeatClaimInfo[];
  claimableAgentIds: string[];
}

export const connectorService = {
  async registerClient(name?: string): Promise<RegisteredConnectorClient> {
    const response = await api.post('/connectors/clients', { name });
    return response.data;
  },

  async listClients(): Promise<ConnectorClientInfo[]> {
    const response = await api.get('/connectors/clients');
    return response.data;
  },

  async revokeClient(clientId: string): Promise<ConnectorClientInfo> {
    const response = await api.delete(`/connectors/clients/${encodeURIComponent(clientId)}`);
    return response.data;
  },

  async listRocks(query: RockListQuery = {}): Promise<RockListResult> {
    const response = await api.get('/connectors/clients/all', { params: query });
    return response.data;
  },

  async getRock(clientId: string): Promise<RockDetail> {
    const response = await api.get(`/connectors/clients/${encodeURIComponent(clientId)}`);
    return response.data;
  },

  async listMyClaims(): Promise<SeatClaimInfo[]> {
    const response = await api.get('/connectors/claims');
    return response.data;
  },

  async listAllClaims(): Promise<ClaimContext> {
    const response = await api.get('/connectors/claims/all');
    return response.data;
  },

  async listEmployeeBots(employeeId: string): Promise<VisibleBotInfo[]> {
    const response = await api.get('/connectors/employee-bots', { params: { employeeId } });
    return response.data;
  },

  async claim(payload: { agentBotId: string; employeeId?: string }): Promise<SeatClaimInfo> {
    const response = await api.post('/connectors/claims', payload);
    return response.data;
  },

  async release(agentBotId: string): Promise<void> {
    await api.delete(`/connectors/claims/${encodeURIComponent(agentBotId)}`);
  },

  async handoff(agentBotId: string, toEmployeeId: string): Promise<SeatClaimInfo> {
    const response = await api.post(`/connectors/claims/${encodeURIComponent(agentBotId)}/handoff`, {
      toEmployeeId,
    });
    return response.data;
  },
};

export default connectorService;
