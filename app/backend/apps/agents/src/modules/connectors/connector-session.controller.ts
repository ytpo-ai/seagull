import { Body, Controller, Get, Param, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { AgentApiKeyService } from '../agent-api-keys/agent-api-key.service';
import { ConnectorSessionService } from './connector-session.service';
import type { CreateSessionInput } from './contracts/agent-connector.interface';

interface CreateSessionBody {
  connectorType: string;
  scenario: string;
  idempotencyKey?: string;
  startConfig?: { enabledLayers?: string[]; disabledLayers?: string[] };
  model?: { providerId: string; modelId: string };
}

/**
 * 外部 agent「连接·绑定角色」端点（AGENT_CONNECTOR_PROTOCOL.MD §4 ①/②/⑤）。
 * - 走 Bearer agent API Key 鉴权（B4），鉴权由 agents 服务完成。
 * - 用 `@Res()` 返回原始 JSON，绕过全局 ResponseInterceptor（与 /v1/chat/completions 一致）。
 */
@Controller('v1/connectors')
export class ConnectorSessionController {
  constructor(
    private readonly agentApiKeyService: AgentApiKeyService,
    private readonly connectorSessionService: ConnectorSessionService,
  ) {}

  @Post('sessions')
  async createSession(@Req() req: Request, @Res() res: Response, @Body() body: CreateSessionBody): Promise<void> {
    const agentId = await this.resolveAgentId(req, res);
    if (!agentId) return;

    try {
      const input: CreateSessionInput = {
        connectorType: body.connectorType,
        agentId,
        scenario: body.scenario,
        idempotencyKey: body.idempotencyKey,
        startConfig: body.startConfig,
        model: body.model,
      };
      const session = await this.connectorSessionService.createSession(agentId, input);
      res.status(200).json(session);
    } catch (error) {
      this.writeError(res, error);
    }
  }

  @Get('sessions/:id/context')
  async getContext(@Req() req: Request, @Res() res: Response, @Param('id') sessionId: string): Promise<void> {
    const agentId = await this.resolveAgentId(req, res);
    if (!agentId) return;

    try {
      const context = await this.connectorSessionService.getContext(agentId, sessionId);
      res.status(200).json(context);
    } catch (error) {
      this.writeError(res, error);
    }
  }

  @Post('sessions/:id/complete')
  async completeSession(@Req() req: Request, @Res() res: Response, @Param('id') sessionId: string): Promise<void> {
    const agentId = await this.resolveAgentId(req, res);
    if (!agentId) return;

    try {
      await this.connectorSessionService.completeSession(agentId, sessionId);
      res.status(200).json({ sessionId, status: 'completed' });
    } catch (error) {
      this.writeError(res, error);
    }
  }

  // ---- helpers ----

  private async resolveAgentId(req: Request, res: Response): Promise<string | null> {
    const agentApiKey = this.extractBearerToken(req);
    if (!agentApiKey) {
      this.writeStatus(res, 401, 'Missing Agent API Key');
      return null;
    }
    const auth = await this.agentApiKeyService.resolveAgentByKey(agentApiKey);
    if (!auth) {
      this.writeStatus(res, 401, 'Invalid Agent API Key');
      return null;
    }
    return auth.agentId;
  }

  private extractBearerToken(req: Request): string {
    const authHeader = req.headers.authorization as string | undefined;
    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return '';
  }

  private writeError(res: Response, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error || 'unknown error');
    let status = 500;
    if (message.includes('Session not found')) status = 404;
    if (message.includes('does not belong')) status = 403;
    if (message.includes('not found or inactive')) status = 404;
    this.writeStatus(res, status, message);
  }

  private writeStatus(res: Response, status: number, message: string): void {
    if (res.headersSent) {
      res.end();
      return;
    }
    res.status(status).json({ error: { message, type: 'connector_error', code: status } });
  }
}
