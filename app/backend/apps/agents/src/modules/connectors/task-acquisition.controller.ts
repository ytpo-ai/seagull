import { Controller, Get, Param, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { AgentApiKeyService } from '../agent-api-keys/agent-api-key.service';
import { TaskAcquisitionService } from './task-acquisition.service';

/**
 * 外部 agent 领取任务端点（形态 A，EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD §2.2）。
 * - Bearer agent API Key 鉴权（B4，复用 AgentApiKeyService），与 connector-session 一致。
 */
@Controller('v1/connectors')
export class TaskAcquisitionController {
  constructor(
    private readonly agentApiKeyService: AgentApiKeyService,
    private readonly taskAcquisitionService: TaskAcquisitionService,
  ) {}

  @Get('sessions/:id/tasks')
  async listTasks(@Req() req: Request, @Res() res: Response, @Param('id') sessionId: string): Promise<void> {
    const agentId = await this.resolveAgentId(req, res);
    if (!agentId) return;
    try {
      const tasks = await this.taskAcquisitionService.listTasks(agentId, sessionId);
      res.status(200).json({ tasks });
    } catch (error) {
      this.writeError(res, error);
    }
  }

  @Post('sessions/:id/tasks/:taskId/claim')
  async claim(
    @Req() req: Request,
    @Res() res: Response,
    @Param('id') sessionId: string,
    @Param('taskId') taskId: string,
  ): Promise<void> {
    const agentId = await this.resolveAgentId(req, res);
    if (!agentId) return;
    try {
      const result = await this.taskAcquisitionService.claim(agentId, sessionId, taskId);
      res.status(200).json(result);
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
    if (message.includes('Session not found') || message.includes('Agent not found')) status = 404;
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
