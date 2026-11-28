import api from './api';

export type McpTransport = 'streamable-http' | 'sse' | 'stdio';

export interface McpClientServer {
  id: string;
  name: string;
  transport: McpTransport;
  url?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  hasAuth: boolean;
  enabled: boolean;
  lastStatus?: string;
  lastCheckedAt?: Date | string;
  lastDiscoveredAt?: Date | string;
  discoveredToolCount: number;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface McpClientServerInput {
  name: string;
  transport: McpTransport;
  url?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  headers?: Record<string, string>;
  enabled?: boolean;
}

export interface McpDiscoveredTool {
  toolId: string;
  name: string;
  description: string;
}

export const mcpService = {
  async listServers(): Promise<McpClientServer[]> {
    const response = await api.get('/v1/mcp-client/servers');
    return response.data;
  },

  async getServer(id: string): Promise<McpClientServer> {
    const response = await api.get(`/v1/mcp-client/servers/${id}`);
    return response.data;
  },

  async createServer(input: McpClientServerInput): Promise<McpClientServer> {
    const response = await api.post('/v1/mcp-client/servers', input);
    return response.data;
  },

  async updateServer(id: string, input: McpClientServerInput): Promise<McpClientServer> {
    const response = await api.put(`/v1/mcp-client/servers/${id}`, input);
    return response.data;
  },

  async deleteServer(id: string): Promise<void> {
    await api.delete(`/v1/mcp-client/servers/${id}`);
  },

  async testConnection(id: string): Promise<{ ok: boolean; message: string; toolCount: number }> {
    const response = await api.post(`/v1/mcp-client/servers/${id}/test`);
    return response.data;
  },

  async discover(id: string): Promise<{ tools: McpDiscoveredTool[]; count: number }> {
    const response = await api.post(`/v1/mcp-client/servers/${id}/discover`);
    return response.data;
  },

  async listTools(id: string): Promise<McpDiscoveredTool[]> {
    const response = await api.get(`/v1/mcp-client/servers/${id}/tools`);
    return response.data;
  },
};
