import { Body, Controller, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { LlmProxyService } from './llm-proxy.service';
import type { ChatCompletionRequest } from './llm-proxy.types';

/**
 * LLM Proxy 对外端点（D-001/D-018）：OpenAI-compatible `/v1/chat/completions`。
 * - 外部 agent 把 base_url 指向 Seagull、api_key 填 agent API Key，即可零改造接入。
 * - 本控制器用 `@Res()` 直接写响应，绕过全局 ResponseInterceptor（返回原始 OpenAI 格式）。
 */
@Controller('v1/chat/completions')
export class LlmProxyController {
  constructor(private readonly llmProxyService: LlmProxyService) {}

  @Post()
  async chat(@Req() req: Request, @Res() res: Response, @Body() body: ChatCompletionRequest): Promise<void> {
    const agentApiKey = this.extractBearerToken(req);
    if (!agentApiKey) {
      return this.writeError(res, 401, 'Missing Agent API Key');
    }

    try {
      if (body?.stream) {
        await this.handleStream(res, agentApiKey, body);
        return;
      }
      const response = await this.llmProxyService.complete(agentApiKey, body);
      res.status(200).json(response);
    } catch (error) {
      const status = this.resolveErrorStatus(error);
      this.writeError(res, status, this.errMsg(error));
    }
  }

  private async handleStream(res: Response, agentApiKey: string, body: ChatCompletionRequest): Promise<void> {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    try {
      await this.llmProxyService.stream(agentApiKey, body, (chunk) => {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      });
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

  private extractBearerToken(req: Request): string {
    const authHeader = req.headers.authorization as string | undefined;
    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return '';
  }

  private resolveErrorStatus(error: unknown): number {
    const message = this.errMsg(error).toLowerCase();
    if (message.includes('invalid agent api key') || message.includes('not found or inactive')) return 401;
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
