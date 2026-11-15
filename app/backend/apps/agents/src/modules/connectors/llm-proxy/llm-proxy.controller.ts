import { Body, Controller, Param, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { LlmProxyService } from './llm-proxy.service';
import { ConnectorClientService } from '../connector-client/connector-client.service';
import type { ChatCompletionRequest, ConnectorProvenance } from './llm-proxy.types';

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
  ) {}

  @Post('chat/completions')
  async chat(@Req() req: Request, @Res() res: Response, @Body() body: ChatCompletionRequest): Promise<void> {
    const agentApiKey = this.extractBearerToken(req);
    if (!agentApiKey) {
      return this.writeError(res, 401, 'Missing Agent API Key');
    }
    const provenance = this.extractProvenance(req);

    try {
      if (body?.stream) {
        await this.handleStream(res, agentApiKey, body, provenance);
        return;
      }
      const response = await this.llmProxyService.complete(agentApiKey, body, provenance);
      res.status(200).json(response);
    } catch (error) {
      const status = this.resolveErrorStatus(error);
      this.writeError(res, status, this.errMsg(error));
    }
  }

  /** Rock 中转（D-034）：connector key 鉴权 → employeeId，URL `agentBotId` 定位 agent，ownership 校验在 service。 */
  @Post('bots/:agentBotId/chat/completions')
  async chatForBot(
    @Req() req: Request,
    @Res() res: Response,
    @Param('agentBotId') agentBotId: string,
    @Body() body: ChatCompletionRequest,
  ): Promise<void> {
    const connectorKey = this.extractBearerToken(req);
    const identity = connectorKey ? await this.connectorClientService.resolveClientByKey(connectorKey) : null;
    if (!identity) {
      return this.writeError(res, 401, 'Invalid Connector Key');
    }
    const provenance = this.extractProvenance(req);

    try {
      if (body?.stream) {
        await this.handleStreamForBot(res, identity.employeeId, agentBotId, body, provenance);
        return;
      }
      const response = await this.llmProxyService.completeForBot(identity.employeeId, agentBotId, body, provenance);
      res.status(200).json(response);
    } catch (error) {
      const status = this.resolveErrorStatus(error);
      this.writeError(res, status, this.errMsg(error));
    }
  }

  private async handleStream(res: Response, agentApiKey: string, body: ChatCompletionRequest, provenance: ConnectorProvenance): Promise<void> {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    try {
      await this.llmProxyService.stream(agentApiKey, body, (chunk) => {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }, provenance);
      res.write('data: [DONE]\n\n');
      res.end();
    } catch (error) {
      // 流已开始的错误：写入一个 error 事件后结束
      res.write(
        `data: ${JSON.stringify({ error: { message: this.errMsg(error), type: 'proxy_error' } })}\n\n`,
      );
      res.end();
    }
  }

  private async handleStreamForBot(
    res: Response,
    employeeId: string,
    agentBotId: string,
    body: ChatCompletionRequest,
    provenance: ConnectorProvenance,
  ): Promise<void> {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    try {
      await this.llmProxyService.streamForBot(employeeId, agentBotId, body, (chunk) => {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }, provenance);
      res.write('data: [DONE]\n\n');
      res.end();
    } catch (error) {
      res.write(
        `data: ${JSON.stringify({ error: { message: this.errMsg(error), type: 'proxy_error' } })}\n\n`,
      );
      res.end();
    }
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
}
