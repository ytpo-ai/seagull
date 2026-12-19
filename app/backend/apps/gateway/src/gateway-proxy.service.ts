import { BadGatewayException, GatewayTimeoutException, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import axios, { AxiosRequestConfig } from 'axios';
import { encodeUserContext, signEncodedContext } from '@libs/auth';
import { GatewayUserContext } from '@libs/contracts';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { OperationLog, OperationLogDocument } from '../../../src/shared/schemas/operation-log.schema';
import { Employee, EmployeeDocument, EmployeeType } from '../../../src/shared/schemas/employee.schema';

/** Rock LLM 溯源/session 头：由 `cloud-llm-adapter` / `rock-llm-relay` 注入，gateway 需透传到 agents 的 `LlmProxyController`。 */
const LLM_PROVENANCE_HEADERS = [
  'x-rock-session-id',
  'x-session-id',
  'x-conversation-id',
  'x-seagull-relayed',
  'x-seagull-agent-bot-id',
  'x-seagull-employee-id',
  'x-seagull-connector-client-id',
  'x-rock-llm-source',
] as const;

@Injectable()
export class GatewayProxyService {
  private readonly logger = new Logger(GatewayProxyService.name);
  private readonly agentsBaseUrl = process.env.AGENTS_SERVICE_URL || 'http://localhost:3002';
  private readonly legacyBaseUrl = process.env.LEGACY_SERVICE_URL || 'http://localhost:3001';
  private readonly lifeScriptBaseUrl = String(process.env.LIFE_SCRIPT_BASE_URL || 'http://localhost:3101')
    .trim()
    .replace(/\/+$/, '');
  // private readonly engineeringIntelligenceBaseUrl =
  //   process.env.ENGINEERING_INTELLIGENCE_SERVICE_URL || 'http://localhost:3004';
  private readonly contextSecret = process.env.INTERNAL_CONTEXT_SECRET || 'internal-context-secret';
  private readonly defaultProxyTimeoutMs = this.parseTimeout(process.env.GATEWAY_PROXY_TIMEOUT_MS, 30000);
  private readonly debugRunTimeoutMs = this.parseTimeout(process.env.GATEWAY_DEBUG_RUN_TIMEOUT_MS, 180000);
  private readonly sseProxyTimeoutMs = this.parseTimeout(process.env.GATEWAY_SSE_PROXY_TIMEOUT_MS, 1800000);
  private readonly sensitiveKeyPattern = /password|passwd|secret|token|authorization|cookie|api[-_]?key/i;

  constructor(
    @InjectModel(OperationLog.name) private readonly operationLogModel: Model<OperationLogDocument>,
    @InjectModel(Employee.name) private readonly employeeModel: Model<EmployeeDocument>,
  ) {}

  resolveTarget(originalUrl: string): string {
    // if (
    //   originalUrl.startsWith('/api/ei') ||
    //   originalUrl.startsWith('/api/engineering-intelligence')
    // ) {
    //   return this.engineeringIntelligenceBaseUrl;
    // }

    if (originalUrl.startsWith('/v1/')) {
      return this.agentsBaseUrl;
    }

    if (
      originalUrl.startsWith('/api/agents') ||
      originalUrl.startsWith('/api/tools') ||
      originalUrl.startsWith('/api/v1/mcp') ||
      originalUrl.startsWith('/api/v1/mcp-client') ||
      originalUrl.startsWith('/api/skills') ||
      originalUrl.startsWith('/api/memos') ||
      originalUrl.startsWith('/api/models') ||
      originalUrl.startsWith('/api/model-management') ||
      originalUrl.startsWith('/api/providers') ||
      originalUrl.startsWith('/api/usage') ||
      originalUrl.startsWith('/api/dashboard') ||
      originalUrl.startsWith('/api/prompt-registry') ||
      originalUrl.startsWith('/api/agent-action-logs') ||
      originalUrl.startsWith('/api/llm-logs') ||
      originalUrl.startsWith('/api/inner-messages') ||
      originalUrl.startsWith('/api/inner-message-subscriptions') ||
      originalUrl.startsWith('/api/message-center/inner-messages') ||
      originalUrl.startsWith('/api/work-queue') ||
      originalUrl.startsWith('/api/hr/evaluations') ||
      originalUrl.startsWith('/api/connectors')
    ) {
      return this.agentsBaseUrl;
    }

    if (originalUrl.startsWith('/api/life-script')) {
      return this.lifeScriptBaseUrl;
    }

    return this.legacyBaseUrl;
  }

  private getSourceService(originalUrl: string): 'agents' | 'legacy' | 'life-script' {
    const target = this.resolveTarget(originalUrl);
    if (target === this.agentsBaseUrl) {
      return 'agents';
    }
    // if (target === this.engineeringIntelligenceBaseUrl) {
    //   return 'engineering-intelligence';
    // }
    if (target === this.lifeScriptBaseUrl) {
      return 'life-script';
    }
    return 'legacy';
  }

  private sanitizeForLog(input: unknown, depth = 0): unknown {
    if (input === null || input === undefined) return input;
    if (depth > 4) return '[Truncated]';

    if (Array.isArray(input)) {
      return input.slice(0, 20).map((item) => this.sanitizeForLog(item, depth + 1));
    }

    if (typeof input === 'object') {
      const result: Record<string, unknown> = {};
      Object.entries(input as Record<string, unknown>).forEach(([key, value]) => {
        if (this.sensitiveKeyPattern.test(key)) {
          result[key] = '[REDACTED]';
          return;
        }
        result[key] = this.sanitizeForLog(value, depth + 1);
      });
      return result;
    }

    if (typeof input === 'string') {
      if (input.length > 500) {
        return `${input.slice(0, 500)}...[truncated]`;
      }
      return input;
    }

    return input;
  }

  private extractIp(req: any): string | undefined {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.length) {
      return forwarded.split(',')[0].trim();
    }
    return req.ip || req.socket?.remoteAddress;
  }

  private async findHumanSnapshot(employeeId: string): Promise<{ humanEmployeeId: string; assistantAgentId?: string } | null> {
    const human = await this.employeeModel
      .findOne({ id: employeeId, type: EmployeeType.HUMAN })
      .select({ id: 1, exclusiveAssistantAgentId: 1 })
      .lean()
      .exec();

    if (!human?.id) {
      return null;
    }

    return {
      humanEmployeeId: human.id,
      assistantAgentId: human.exclusiveAssistantAgentId,
    };
  }

  private async recordOperationLog(params: {
    req: any;
    userContext?: GatewayUserContext;
    statusCode: number;
    durationMs: number;
    requestId: string;
    sourceService: 'agents' | 'legacy' | 'life-script';
    errorMessage?: string;
  }): Promise<void> {
    const { req, userContext, statusCode, durationMs, requestId, sourceService, errorMessage } = params;
    if (!userContext?.employeeId) return;

    const method = String(req.method || '').toUpperCase();
    if (method === 'GET') {
      return;
    }

    const path = (req.originalUrl || req.url || '').split('?')[0] || '/';
    if (path === '/api/operation-logs') {
      return;
    }

    const snapshot = await this.findHumanSnapshot(userContext.employeeId);
    if (!snapshot) return;

    const payload = this.sanitizeForLog(req.body) as Record<string, unknown>;
    const query = this.sanitizeForLog(req.query) as Record<string, unknown>;

    await this.operationLogModel.create({
      humanEmployeeId: snapshot.humanEmployeeId,
      assistantAgentId: snapshot.assistantAgentId,
      action: `${method} ${path}`,
      resource: path,
      httpMethod: method,
      statusCode,
      success: statusCode < 400,
      requestId,
      ip: this.extractIp(req),
      userAgent: req.headers['user-agent'],
      query,
      payload,
      responseSummary: errorMessage ? { error: errorMessage } : undefined,
      sourceService,
      durationMs,
      timestamp: new Date(),
    });
  }

  private parseRuntimeControlPath(path: string): { action: string; runId: string } | null {
    const match = path.match(/^\/api\/agents\/runtime\/runs\/([^/]+)\/(pause|resume|cancel|replay)$/);
    if (match) {
      return { runId: match[1], action: match[2] };
    }

    if (path === '/api/agents/runtime/outbox/dead-letter/requeue') {
      return { runId: 'outbox', action: 'dead_letter_requeue' };
    }

    if (path === '/api/agents/runtime/maintenance/purge-legacy') {
      return { runId: 'maintenance', action: 'purge_legacy' };
    }

    return null;
  }

  private parseTimeout(value: string | undefined, fallback: number): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return fallback;
    }
    return parsed;
  }

  private resolveTimeoutMs(path: string): number {
    if (this.isSseTaskEventsPath(path)) {
      return this.sseProxyTimeoutMs;
    }
    if (/^\/v1\/chat\/completions$/.test(path)) {
      return this.sseProxyTimeoutMs;
    }
    if (/^\/v1\/responses$/.test(path) || /^\/v1\/bots\/[^/]+\/responses$/.test(path)) {
      return this.sseProxyTimeoutMs;
    }
    if (/^\/api\/orchestration\/tasks\/[^/]+\/debug-run$/.test(path)) {
      return this.debugRunTimeoutMs;
    }
    return this.defaultProxyTimeoutMs;
  }

  private isSseTaskEventsPath(path: string): boolean {
    return /^\/api\/agents\/tasks\/[^/]+\/events$/.test(path);
  }

  buildSignedHeaders(userContext?: GatewayUserContext): Record<string, string> {
    if (!userContext) return {};
    const encoded = encodeUserContext(userContext);
    const signature = signEncodedContext(encoded, this.contextSecret);
    return {
      'x-user-context': encoded,
      'x-user-signature': signature,
    };
  }

  /** 是否为 LLM Proxy 路径（`/v1/chat/completions`、`/v1/responses`、`/v1/bots/{agentBotId}/{…}`）。 */
  private isLlmProxyPath(path: string): boolean {
    return path === '/v1/chat/completions'
      || path === '/v1/responses'
      || /^\/v1\/bots\/[^/]+\/(chat\/completions|responses|messages)$/.test(path);
  }

  /** 是否为 relay 转发的 MCP 端点（D-034）：同样需要透传 relay 溯源头。 */
  private isMcpRelayPath(path: string): boolean {
    return path === '/api/v1/mcp';
  }

  async forward(req: any, res: any): Promise<void> {
    const start = Date.now();
    const requestId = (req.headers['x-request-id'] as string) || randomUUID();
    const originalUrl = req.originalUrl || req.url;
    const targetBase = this.resolveTarget(originalUrl);
    const sourceService = this.getSourceService(originalUrl);
    const pathOnly = String(originalUrl || '').split('?')[0] || '/';
    const runtimeControl = this.parseRuntimeControlPath(pathOnly);
    const rewrittenPath = pathOnly.startsWith('/v1/')
      ? `/api${pathOnly}`
      : pathOnly.startsWith('/api/life-script')
        ? pathOnly.replace('/api/life-script', '/api')
        : pathOnly;
    const targetUrl = `${targetBase}${rewrittenPath}`;

    const headers: Record<string, string> = {};
    if (req.headers['content-type']) {
      headers['content-type'] = req.headers['content-type'];
    }
    if (req.headers.authorization) {
      headers.authorization = req.headers.authorization;
    }
    headers['x-request-id'] = requestId;

    Object.assign(headers, this.buildSignedHeaders(req.userContext));

    // 转发 Project API Key 上下文到下游服务
    if (req.projectApiKeyContext) {
      headers['x-project-api-key-context'] = Buffer.from(
        JSON.stringify(req.projectApiKeyContext),
      ).toString('base64url');
    }

    // 转发 Agent（bot）API Key 透传标记到下游服务（REQ-0167）
    if (req.agentApiKeyContext) {
      headers['x-agent-api-key-context'] = Buffer.from(
        JSON.stringify(req.agentApiKeyContext),
      ).toString('base64url');
    }

    // 透传 Rock LLM 溯源/session 头（REQ-0136/0147/0148）：这些头只在 LLM Proxy 路径与 relay MCP 路径上有意义，
    // gateway 若丢弃，llm_logs 的 rockSessionId / toolSessionId / relayed 等会缺失，MCP 的 x-seagull-agent-bot-id 也会丢失。
    if (this.isLlmProxyPath(pathOnly) || this.isMcpRelayPath(pathOnly)) {
      for (const name of LLM_PROVENANCE_HEADERS) {
        const value = req.headers?.[name];
        if (typeof value === 'string' && value.trim() !== '') {
          headers[name] = value.trim();
        }
      }
    }

    const timeoutMs = this.resolveTimeoutMs(pathOnly);
    const isResponsesPath = pathOnly === '/v1/responses' || /^\/v1\/bots\/[^/]+\/responses$/.test(pathOnly);
    const wantsSse =
      this.isSseTaskEventsPath(pathOnly) ||
      String(req.headers.accept || '').toLowerCase().includes('text/event-stream') ||
      (pathOnly === '/v1/chat/completions' && (req.body as { stream?: boolean } | undefined)?.stream === true) ||
      (isResponsesPath && (req.body as { stream?: boolean } | undefined)?.stream === true);
    const config: AxiosRequestConfig = {
      url: targetUrl,
      method: req.method,
      headers,
      params: req.query,
      data: ['GET', 'HEAD'].includes(req.method) ? undefined : req.body,
      validateStatus: () => true,
      timeout: timeoutMs,
      responseType: wantsSse ? 'stream' : 'arraybuffer',
    };

    try {
      const response = await axios.request(config);
      const latency = Date.now() - start;
      Object.entries(response.headers || {}).forEach(([key, value]) => {
        if (value === undefined) return;
        if (key.toLowerCase() === 'transfer-encoding') return;
        res.setHeader(key, value as any);
      });
      res.setHeader('x-request-id', requestId);
      this.logger.log(
        `requestId=${requestId} ${req.method} ${req.originalUrl || req.url} -> ${targetBase} status=${response.status} latency=${latency}ms`,
      );

      if (runtimeControl) {
        const actorId = req.userContext?.employeeId || 'unknown';
        const actorRole = req.userContext?.role || 'unknown';
      }

      void this.recordOperationLog({
        req,
        userContext: req.userContext,
        statusCode: response.status,
        durationMs: latency,
        requestId,
        sourceService,
      }).catch((error) => {
        const message = error instanceof Error ? error.message : 'Unknown operation log error';
        this.logger.warn(`requestId=${requestId} operation log skipped: ${message}`);
      });

      if (wantsSse) {
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.status(response.status);
        const stream = response.data as NodeJS.ReadableStream;
        stream.on('error', () => {
          res.end();
        });
        req.on('close', () => {
          if (typeof (stream as any).destroy === 'function') {
            (stream as any).destroy();
          }
        });
        stream.pipe(res);
        return;
      }

      res.status(response.status).send(response.data);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gateway proxy error';
      const latency = Date.now() - start;
      this.logger.error(
        `requestId=${requestId} ${req.method} ${req.originalUrl || req.url} -> ${targetBase} failed latency=${latency}ms: ${message}`,
      );

      if (runtimeControl) {
        const actorId = req.userContext?.employeeId || 'unknown';
        const actorRole = req.userContext?.role || 'unknown';
        this.logger.warn(
          `runtime_control_audit requestId=${requestId} action=${runtimeControl.action} runId=${runtimeControl.runId} actorId=${actorId} actorRole=${actorRole} status=failed error=${message}`,
        );
      }

      void this.recordOperationLog({
        req,
        userContext: req.userContext,
        statusCode: 500,
        durationMs: latency,
        requestId,
        sourceService,
        errorMessage: message,
      }).catch((logError) => {
        const logMessage = logError instanceof Error ? logError.message : 'Unknown operation log error';
        this.logger.warn(`requestId=${requestId} operation log skipped: ${logMessage}`);
      });

      if (axios.isAxiosError(error) && error.code === 'ECONNABORTED') {
        const timeoutSeconds = Math.ceil(timeoutMs / 1000);
        throw new GatewayTimeoutException(`Gateway request timeout ${timeoutSeconds}s`);
      }

      throw new BadGatewayException('Gateway proxy failed');
    }
  }
}
