import api from '../lib/axios';

export interface ConnectorClientInfo {
  clientId: string;
  employeeId: string;
  name: string;
  keyPrefix: string;
  isActive: boolean;
  lastSeenAt?: string;
  createdAt?: string;
}

export interface RegisteredConnectorClient extends ConnectorClientInfo {
  /** 明文 key，仅生成时返回一次。 */
  key: string;
}

export interface SeatClaimInfo {
  agentBotId: string;
  employeeId: string;
  claimedAt: string;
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

  async listMyClaims(): Promise<SeatClaimInfo[]> {
    const response = await api.get('/connectors/claims');
    return response.data;
  },

  async listAllClaims(): Promise<ClaimContext> {
    const response = await api.get('/connectors/claims/all');
    return response.data;
  },

  async claim(payload: { agentBotId: string; employeeId?: string }): Promise<SeatClaimInfo> {
    const response = await api.post('/connectors/claims', payload);
    return response.data;
  },

  async release(agentBotId: string): Promise<void> {
    await api.delete(`/connectors/claims/${encodeURIComponent(agentBotId)}`);
  },
};

export default connectorService;
