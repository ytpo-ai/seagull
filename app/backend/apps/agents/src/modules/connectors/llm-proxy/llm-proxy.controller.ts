import { Body, Controller, Get, Param, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { LlmProxyService, type PassthroughCompleteResult, type PassthroughStreamResult } from './llm-proxy.service';
import { ConnectorClientService } from '../connector-client/connector-client.service';
import { LlmLogService } from '../../llm-logs/llm-log.service';
import { WireProtocol } from '@libs/contracts';
import type { ChatCompletionRequest, ConnectorProvenance } from './llm-proxy.types';
import type { ResponsesRequest } from './llm-proxy-responses.types';
import type { AnthropicRequest } from './llm-proxy-anthropic.types';

/** 失败路径 llm_log 埋点所需的端点级上下文（不含最终 status/error，由 handler 补全）。 */
interface LlmLogFailureCtx {
  startedAt: string;
  body?: { model?: string; sessionId?: string } | null;
  provenance?: ConnectorProvenance;
  agentBotId?: string;
  pathSuffix: string;
  wireProtocol: WireProtocol;
}

interface LlmLogFailureMeta extends LlmLogFailureCtx {
  status: number;
  error: string;
}

/**
 * LLM Proxy 对外端点（D-001/D-018）：OpenAI-compatible `/v1/chat/completions`。
 * - 外部 agent 把 base_url 指向 Seagull、api_key 填 agent API Key，即可零改造接入。
 * - 经 Rock 中转（D-034）时，走 `/v1/bots/{agentBotId}/chat/completions`：connector key 鉴权 + URL 定位 agent。
 * - 本控制器用 `@Res()` 直接写响应，绕过全局 ResponseInterceptor（返回原始 OpenAI 格式）。
 */
@Controller('v1')
export class LlmProxyController {
  constructor(
    private readonly llmProxyService: LlmProxyService,
    private readonly connectorClientService: ConnectorClientService,
    private readonly llmLogService: LlmLogService,
  ) {}

  @Post('chat/completions')
  async chat(@Req() req: Request, @Res() res: Response, @Body() body: ChatCompletionRequest): Promise<void> {
    const startedAt = new Date().toISOString();
    const agentApiKey = this.extractBearerToken(req);
    if (!agentApiKey) {
      return this.writeError(res, 401, 'Missing Agent API Key');
    }
    const provenance = this.extractProvenance(req);
    const logCtx: LlmLogFailureCtx = { startedAt, body, provenance, pathSuffix: '/chat/completions', wireProtocol: 'chat-completions' };

    if (body?.stream) {
      await this.handlePassthroughStream(res, 'chat-completions', (onChunk) => this.llmProxyService.stream(agentApiKey, body, provenance, onChunk), logCtx);
      return;
    }
    await this.handlePassthroughComplete(res, () => this.llmProxyService.complete(agentApiKey, body, provenance), logCtx);
  }

  /** Responses API（agent key 直连）。 */
  @Post('responses')
  async responses(@Req() req: Request, @Res() res: Response, @Body() body: ResponsesRequest): Promise<void> {
    const startedAt = new Date().toISOString();
    const agentApiKey = this.extractBearerToken(req);
    if (!agentApiKey) {
      return this.writeError(res, 401, 'Missing Agent API Key');
    }
    const provenance = this.extractProvenance(req);
    const logCtx: LlmLogFailureCtx = { startedAt, body, provenance, pathSuffix: '/responses', wireProtocol: 'openai-responses' };

    if (body?.stream) {
      await this.handlePassthroughStream(res, 'openai-responses', (onChunk) => this.llmProxyService.streamResponses(agentApiKey, body, provenance, onChunk), logCtx);
      return;
    }
    await this.handlePassthroughComplete(res, () => this.llmProxyService.completeResponses(agentApiKey, body, provenance), logCtx);
  }

  /** Rock 中转（D-034）：connector key 鉴权 → employeeId，URL `agentBotId` 定位 agent，ownership 校验在 service。 */
  @Post('bots/:agentBotId/chat/completions')
  async chatForBot(
    @Req() req: Request,
    @Res() res: Response,
    @Param('agentBotId') agentBotId: string,
    @Body() body: ChatCompletionRequest,
  ): Promise<void> {
    const startedAt = new Date().toISOString();
    const identity = await this.resolveConnectorIdentity(req);
    if (!identity) {
      return this.writeError(res, 401, 'Invalid Connector Key');
    }
    const provenance = this.extractProvenance(req);
    provenance.employeeId = identity.employeeId;
    provenance.connectorClientId = identity.clientId;
    const logCtx: LlmLogFailureCtx = { startedAt, body, provenance, agentBotId, pathSuffix: '/chat/completions', wireProtocol: 'chat-completions' };

    if (body?.stream) {
      await this.handlePassthroughStream(res, 'chat-completions', (onChunk) => this.llmProxyService.streamForBot(identity.employeeId, agentBotId, body, provenance, onChunk), logCtx);
      return;
    }
    await this.handlePassthroughComplete(res, () => this.llmProxyService.completeForBot(identity.employeeId, agentBotId, body, provenance), logCtx);
  }

  /** Responses API（Rock 中转：connector key 鉴权 + URL agent id，ownership 校验在 service）。 */
  @Post('bots/:agentBotId/responses')
  async responsesForBot(
    @Req() req: Request,
    @Res() res: Response,
    @Param('agentBotId') agentBotId: string,
    @Body() body: ResponsesRequest,
  ): Promise<void> {
    const startedAt = new Date().toISOString();
    const identity = await this.resolveConnectorIdentity(req);
    if (!identity) {
      return this.writeError(res, 401, 'Invalid Connector Key');
    }
    const provenance = this.extractProvenance(req);
    provenance.employeeId = identity.employeeId;
    provenance.connectorClientId = identity.clientId;
    const logCtx: LlmLogFailureCtx = { startedAt, body, provenance, agentBotId, pathSuffix: '/responses', wireProtocol: 'openai-responses' };

    if (body?.stream) {
      await this.handlePassthroughStream(res, 'openai-responses', (onChunk) => this.llmProxyService.streamForBotResponses(identity.employeeId, agentBotId, body, provenance, onChunk), logCtx);
      return;
    }
    await this.handlePassthroughComplete(res, () => this.llmProxyService.completeForBotResponses(identity.employeeId, agentBotId, body, provenance), logCtx);
  }

  /** Anthropic Messages API（Rock 中转：connector key 鉴权 + URL agent id，ownership 校验在 service）。 */
  @Post('bots/:agentBotId/messages')
  async messagesForBot(
    @Req() req: Request,
    @Res() res: Response,
    @Param('agentBotId') agentBotId: string,
    @Body() body: AnthropicRequest,
  ): Promise<void> {
    const startedAt = new Date().toISOString();
    const identity = await this.resolveConnectorIdentity(req);
    if (!identity) {
      return this.writeError(res, 401, 'Invalid Connector Key');
    }
    const provenance = this.extractProvenance(req);
    provenance.employeeId = identity.employeeId;
    provenance.connectorClientId = identity.clientId;
    const logCtx: LlmLogFailureCtx = { startedAt, body, provenance, agentBotId, pathSuffix: '/messages', wireProtocol: 'anthropic-messages' };

    if (body?.stream) {
      await this.handlePassthroughStream(res, 'anthropic-messages', (onChunk) => this.llmProxyService.streamForBotAnthropic(identity.employeeId, agentBotId, body, provenance, onChunk), logCtx);
      return;
    }
    await this.handlePassthroughComplete(res, () => this.llmProxyService.completeForBotAnthropic(identity.employeeId, agentBotId, body, provenance), logCtx);
  }

  /** Rock 专属助理按 slug 取 skill 全文（REQ-0109）：connector key 鉴权 + URL agent id，绑定池校验在 service。 */
  @Get('bots/:agentBotId/skills/:slug')
  async skillForBot(
    @Req() req: Request,
    @Res() res: Response,
    @Param('agentBotId') agentBotId: string,
    @Param('slug') slug: string,
  ): Promise<void> {
    const identity = await this.resolveConnectorIdentity(req);
    if (!identity) {
      return this.writeError(res, 401, 'Invalid Connector Key');
    }

    try {
      const skill = await this.llmProxyService.getSkillForBot(identity.employeeId, agentBotId, slug);
      res.status(200).json(skill);
    } catch (error) {
      const status = this.resolveErrorStatus(error);
      this.writeError(res, status, this.errMsg(error));
    }
  }

  /** Rock 部署清单：该 bot 绑定的「部署到执行 Agent」skill（含完整 markdown，REQ-0207/REQ-0208）。 */
  @Get('bots/:agentBotId/deploy-skills')
  async deploySkillsForBot(
    @Req() req: Request,
    @Res() res: Response,
    @Param('agentBotId') agentBotId: string,
  ): Promise<void> {
    const identity = await this.resolveConnectorIdentity(req);
    if (!identity) {
      return this.writeError(res, 401, 'Invalid Connector Key');
    }

    try {
      const skills = await this.llmProxyService.listDeploySkillsForBot(identity.employeeId, agentBotId);
      res.status(200).json({ skills });
    } catch (error) {
      const status = this.resolveErrorStatus(error);
      this.writeError(res, status, this.errMsg(error));
    }
  }

  /** 非流式直通：上游原始响应体原样转发（成功）或原样错误转发（失败）。 */
  private async handlePassthroughComplete(
    res: Response,
    run: () => Promise<PassthroughCompleteResult>,
    logCtx: LlmLogFailureCtx,
  ): Promise<void> {
    try {
      const result = await run();
      if (!result.ok) {
        this.recordFailure({ ...logCtx, status: result.status, error: result.rawBody.substring(0, 500) });
        this.writeUpstreamError(res, result.status, result.rawBody);
        return;
      }
      res.status(result.status);
      res.setHeader('Content-Type', 'application/json');
      res.send(result.rawBody);
    } catch (error) {
      const status = this.resolveErrorStatus(error);
      this.recordFailure({ ...logCtx, status, error: this.errMsg(error) });
      this.writeError(res, status, this.errMsg(error));
    }
  }

  /** 流式直通：上游 SSE 按原协议逐行透传，不做 chat 转换。 */
  private async handlePassthroughStream(
    res: Response,
    protocol: WireProtocol,
    run: (onChunk: (chunk: Uint8Array) => void) => Promise<PassthroughStreamResult>,
    logCtx: LlmLogFailureCtx,
  ): Promise<void> {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    try {
      const result = await run((chunk) => res.write(chunk));
      if (!result.ok) {
        this.recordFailure({ ...logCtx, status: result.status, error: result.rawErrorText.substring(0, 500) });
        this.writeStreamError(res, protocol, this.parseUpstreamError(result.rawErrorText));
      }
      res.end();
    } catch (error) {
      this.recordFailure({ ...logCtx, status: this.resolveErrorStatus(error), error: this.errMsg(error) });
      this.writeStreamError(res, protocol, this.errMsg(error));
      res.end();
    }
  }

  private writeUpstreamError(res: Response, status: number, rawBody: string): void {
    if (res.headersSent) {
      res.end();
      return;
    }
    res.status(status);
    res.setHeader('Content-Type', 'application/json');
    try {
      res.json(JSON.parse(rawBody));
    } catch {
      res.json({ error: { message: rawBody.substring(0, 500), type: 'proxy_error', code: status } });
    }
  }

  private parseUpstreamError(raw: string): string {
    try {
      const parsed = JSON.parse(raw);
      const message = (parsed as { error?: { message?: unknown }; message?: unknown }).error?.message
        ?? (parsed as { message?: unknown }).message
        ?? raw;
      return String(message || raw).substring(0, 500);
    } catch {
      return raw.substring(0, 500);
    }
  }

  private writeStreamError(res: Response, protocol: WireProtocol, message: string): void {
    if (protocol === 'chat-completions') {
      res.write(`data: ${JSON.stringify({ error: { message, type: 'proxy_error' } })}\n\n`);
      return;
    }
    res.write('event: error\n');
    res.write(`data: ${JSON.stringify({ type: 'error', error: { message, type: 'proxy_error' } })}\n\n`);
  }

  /** connector key → { employeeId, clientId }（与 agent key 分层）。 */
  private async resolveConnectorIdentity(req: Request): Promise<{ employeeId: string; clientId: string } | null> {
    const connectorKey = this.extractBearerToken(req);
    const identity = connectorKey ? await this.connectorClientService.resolveClientByKey(connectorKey) : null;
    return identity ? { employeeId: identity.employeeId, clientId: identity.clientId } : null;
  }

  private extractBearerToken(req: Request): string {
    const authHeader = req.headers.authorization as string | undefined;
    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return '';
  }

  private extractProvenance(req: Request): ConnectorProvenance {
    const headers = req.headers;
    const relayed = String(headers['x-seagull-relayed'] ?? '').trim() === 'true';
    const provenance: ConnectorProvenance = { relayed };
    const agentBotId = String(headers['x-seagull-agent-bot-id'] ?? '').trim();
    const employeeId = String(headers['x-seagull-employee-id'] ?? '').trim();
    const connectorClientId = String(headers['x-seagull-connector-client-id'] ?? '').trim();
    if (agentBotId) provenance.agentBotId = agentBotId;
    if (employeeId) provenance.employeeId = employeeId;
    if (connectorClientId) provenance.connectorClientId = connectorClientId;
    const rockSessionId = String(headers['x-rock-session-id'] ?? '').trim();
    const toolSessionId = String(headers['x-session-id'] ?? headers['x-conversation-id'] ?? '').trim();
    if (rockSessionId) provenance.rockSessionId = rockSessionId;
    if (toolSessionId) provenance.toolSessionId = toolSessionId;
    const relaySource = String(headers['x-rock-llm-source'] ?? '').trim();
    if (relaySource === 'llm-adapter' || relaySource === 'llm-relay') provenance.relaySource = relaySource;
    return provenance;
  }

  private resolveErrorStatus(error: unknown): number {
    const message = this.errMsg(error).toLowerCase();
    if (message.includes('invalid agent api key') || message.includes('not found or inactive')) return 401;
    if (message.includes('does not own bot')) return 403;
    if (message.includes('未配置模型') || message.includes('模型不可用') || message.includes('渠道不可用')) return 400;
    if (message.includes('upstream')) return 502;
    return 500;
  }

  private writeError(res: Response, status: number, message: string): void {
    if (res.headersSent) {
      res.end();
      return;
    }
    res.status(status).json({
      error: { message, type: 'proxy_error', code: status },
    });
  }

  private errMsg(error: unknown): string {
    if (error instanceof Error) return error.message;
    if (typeof error === 'object' && error !== null && 'response' in (error as any)) {
      const response = (error as any).response;
      if (typeof response === 'object' && response !== null && 'message' in response) {
        return String(response.message);
      }
    }
    return String(error || 'unknown error');
  }

  private recordFailure(meta: LlmLogFailureMeta): void {
    void this.llmLogService.record({
      startedAt: meta.startedAt,
      durationMs: Date.now() - Date.parse(meta.startedAt),
      agentBotId: meta.agentBotId ?? meta.provenance?.agentBotId,
      employeeId: meta.provenance?.employeeId,
      connectorClientId: meta.provenance?.connectorClientId,
      relayed: meta.provenance?.relayed ?? false,
      wireProtocol: meta.wireProtocol,
      pathSuffix: meta.pathSuffix,
      rockSessionId: meta.provenance?.rockSessionId,
      toolSessionId: meta.provenance?.toolSessionId,
      requestModel: meta.body?.model,
      status: meta.status,
      success: false,
      error: meta.error,
    });
  }
}
