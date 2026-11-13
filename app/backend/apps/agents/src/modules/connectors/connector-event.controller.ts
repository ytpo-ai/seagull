import { Body, Controller, Param, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { AgentApiKeyService } from '../agent-api-keys/agent-api-key.service';
import { ConnectorEventService } from './connector-event.service';

interface IngestEventInput {
  eventId: string;
  type: string;
  timestamp: string;
  payload?: Record<string, unknown>;
}

/**
 * SDK 事件上报端点（AGENT_CONNECTOR_PROTOCOL.MD §6 ④）。
 * 请求体支持：单条事件、批量事件数组、或 { events: [...] } 包裹。
 */
@Controller('v1/connectors')
export class ConnectorEventController {
  constructor(
    private readonly agentApiKeyService: AgentApiKeyService,
    private readonly connectorEventService: ConnectorEventService,
  ) {}

  @Post('sessions/:id/events')
  async ingest(@Req() req: Request, @Res() res: Response, @Param('id') sessionId: string, @Body() body: unknown): Promise<void> {
    const agentId = await this.resolveAgentId(req, res);
    if (!agentId) return;

    const events = this.normalizeEvents(body);
    if (!events.length) {
      this.writeStatus(res, 400, 'No valid events provided');
      return;
    }

    try {
      const result = await this.connectorEventService.ingest(agentId, sessionId, events);
      res.status(200).json(result);
    } catch (error) {
      this.writeError(res, error);
    }
  }

  // ---- helpers ----

  private normalizeEvents(body: unknown): IngestEventInput[] {
    if (Array.isArray(body)) {
      return body.filter((item) => item && typeof item === 'object');
    }
    if (body && typeof body === 'object') {
      const wrapped = (body as { events?: unknown }).events;
      if (Array.isArray(wrapped)) {
        return wrapped.filter((item) => item && typeof item === 'object');
      }
      const single = body as IngestEventInput;
      if (single.eventId && single.type) {
        return [single];
      }
    }
    return [];
  }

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
