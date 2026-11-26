import api from '../lib/axios';

export interface LlmLogQuery {
  from?: string;
  to?: string;
  agentBotId?: string;
  botKeyword?: string;
  employeeId?: string;
  connectorClientId?: string;
  relayed?: 'true' | 'false' | '';
  wireProtocol?: 'chat-completions' | 'openai-responses' | 'anthropic-messages' | '';
  model?: string;
  sessionId?: string;
  status?: string;
  success?: 'true' | 'false' | '';
  sort?: string;
  page?: number;
  pageSize?: number;
}

export interface LlmLogItem {
  id: string;
  timestamp: string;
  startedAt?: string;
  durationMs?: number;
  agentId?: string;
  agentBotId?: string;
  botName?: string;
  employeeId?: string;
  employeeName?: string;
  connectorClientId?: string;
  connectorName?: string;
  relayed: boolean;
  wireProtocol?: 'chat-completions' | 'openai-responses' | 'anthropic-messages';
  pathSuffix?: string;
  rockSessionId?: string;
  toolSessionId?: string;
  requestModel?: string;
  mappedModel?: string;
  boundModel?: string;
  status?: number;
  success: boolean;
  error?: string;
  tokens?: {
    input?: number;
    output?: number;
    reasoning?: number;
    cacheRead?: number;
    cacheWrite?: number;
    total?: number;
  };
  cost?: number;
  routingReason?: string;
  memoryDegraded?: boolean;
}

export interface LlmLogListResponse {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  logs: LlmLogItem[];
  fetchedAt: string;
}

class LlmLogService {
  async getLlmLogs(query: LlmLogQuery): Promise<LlmLogListResponse> {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => {
      if (value === undefined || value === null || value === '') return;
      params.append(key, String(value));
    });

    const response = await api.get(`/llm-logs?${params.toString()}`);
    return response.data;
  }
}

export const llmLogService = new LlmLogService();
