/**
 * @seagull/agent-sdk —— 薄 TS SDK（D-018/D-020）
 *
 * 只是 HTTP 通路的便捷封装，不承载任何业务逻辑；无 TS 的语言直接调 REST 即可。
 * 端点：POST/GET /v1/connectors/sessions（及其 /context、/complete、/events）。
 */

export interface SeagullClientOptions {
  /** Seagull gateway 对外地址（如 http://localhost:3100） */
  baseUrl: string;
  /** 某个 seagull agent 的 Agent API Key（sk-agent-*） */
  agentApiKey: string;
  /** 请求超时（毫秒），默认 30000 */
  timeoutMs?: number;
}

export interface CreateSessionInput {
  connectorType: string;
  agentId: string;
  scenario: string;
  idempotencyKey?: string;
  startConfig?: { enabledLayers?: string[]; disabledLayers?: string[] };
  model?: { providerId: string; modelId: string };
}

export interface SessionInfo {
  sessionId: string;
  agentId: string;
  connectorType: string;
  scenario: string;
  contextLayers: string[];
}

export interface RoleContext {
  agentId: string;
  roleCode: string;
  tier: 'core_kernel' | 'manager' | 'executor' | 'intern';
  identity: string;
  memory: string;
  contextLayers: string[];
  model: { providerId: string; modelId: string };
  skills: string[];
}

export interface ConnectorEvent {
  eventId: string;
  type: string;
  timestamp?: string;
  payload?: Record<string, unknown>;
}

export class SeagullClient {
  private readonly baseUrl: string;
  private readonly agentApiKey: string;
  private readonly timeoutMs: number;

  constructor(options: SeagullClientOptions) {
    this.baseUrl = String(options.baseUrl || '').replace(/\/+$/, '');
    this.agentApiKey = options.agentApiKey;
    this.timeoutMs = Number(options.timeoutMs || 30_000);
  }

  readonly sessions = {
    create: (input: CreateSessionInput): Promise<SessionInfo> => {
      return this.request<SessionInfo>('POST', '/v1/connectors/sessions', input);
    },
    getContext: (sessionId: string): Promise<RoleContext> => {
      return this.request<RoleContext>('GET', `/v1/connectors/sessions/${sessionId}/context`);
    },
    emit: (sessionId: string, event: ConnectorEvent): Promise<IngestResult> => {
      return this.request<IngestResult>('POST', `/v1/connectors/sessions/${sessionId}/events`, event);
    },
    emitBatch: (sessionId: string, events: ConnectorEvent[]): Promise<IngestResult> => {
      return this.request<IngestResult>('POST', `/v1/connectors/sessions/${sessionId}/events`, { events });
    },
    complete: (sessionId: string): Promise<{ sessionId: string; status: string }> => {
      return this.request<{ sessionId: string; status: string }>(
        'POST',
        `/v1/connectors/sessions/${sessionId}/complete`,
      );
    },
  };

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.agentApiKey}`,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `HTTP ${response.status}`;
        try {
          const data = (await response.json()) as { error?: { message?: string } };
          if (data?.error?.message) message = data.error.message;
        } catch {
          // ignore parse error
        }
        throw new Error(message);
      }

      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }
}

export interface IngestResult {
  accepted: number;
  duplicates: number;
  rejected: number;
  eventIds: string[];
}
