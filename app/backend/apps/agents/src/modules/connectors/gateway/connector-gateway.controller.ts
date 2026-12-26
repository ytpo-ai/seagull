import { BadRequestException, Body, Controller, Get, Param, Post, Query, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { ConnectorGatewayService, RockReportEvent, RockIdentity } from './connector-gateway.service';
import { ConnectorClientService, ToolStatusRow } from '../connector-client/connector-client.service';

interface ReportBody {
  events?: RockReportEvent[];
}

/**
 * ConnectorGateway 端点（REQ-002/REQ-003）：
 * - `POST /v1/connectors/report`：接收 Rock 出站上报（relayed），认领校验后路由。
 * - `POST /v1/connectors/clients/register`：注册 Rock 客户端（员工级 key）。
 * - `GET /v1/connectors/gateway/tasks?employeeId=`：反向推送任务（认领 bot 的活跃工作队列）。
 */
@Controller('v1/connectors')
export class ConnectorGatewayController {
  constructor(
    private readonly connectorGatewayService: ConnectorGatewayService,
    private readonly connectorClientService: ConnectorClientService,
  ) {}

  @Post('report')
  async report(@Req() req: Request, @Res() res: Response, @Body() body: ReportBody): Promise<void> {
    const events = Array.isArray(body?.events) ? body.events : [];
    if (!events.length) {
      return this.writeStatus(res, 400, 'No events provided');
    }

    const identity = await this.resolveIdentity(req, events);
    if (!identity) {
      return this.writeStatus(res, 401, 'Missing Rock client identity (employeeId)');
    }

    try {
      const result = await this.connectorGatewayService.report(events, identity);
      res.status(200).json(result);
    } catch (error) {
      this.writeError(res, error);
    }
  }

  /** REQ-0078：Rock 心跳。bearer key 鉴权，记录最近心跳 + 来源 IP。 */
  @Post('heartbeat')
  async heartbeat(@Req() req: Request): Promise<{ ok: boolean }> {
    const bearer = this.extractBearerToken(req);
    if (!bearer) return { ok: false };
    const client = await this.connectorClientService.resolveClientByKey(bearer);
    if (!client) return { ok: false };
    await this.connectorClientService.heartbeat(client.clientId, this.clientIp(req));
    return { ok: true };
  }

  /** REQ-0141：接收 Rock 上报的外部工具服务状态，bearer key 鉴权后按 clientId upsert。 */
  @Post('tool-status')
  async toolStatus(@Req() req: Request, @Body() body: { tools?: ToolStatusRow[] }): Promise<{ ok: boolean }> {
    const bearer = this.extractBearerToken(req);
    if (!bearer) return { ok: false };
    const client = await this.connectorClientService.resolveClientByKey(bearer);
    if (!client) return { ok: false };
    const tools = Array.isArray(body?.tools) ? body.tools : [];
    await this.connectorClientService.reportToolStatus(client.clientId, client.employeeId, tools);
    return { ok: true };
  }

  @Post('clients/register')
  register(@Body() body: { employeeId: string; name?: string }) {
    return this.connectorClientService.register(body.employeeId, body.name || 'rock-client');
  }

  /** REQ-013：用 key 解析员工级身份（Rock 首次启动加 key 时校验）。 */
  @Post('clients/resolve')
  async resolveClient(@Body() body: { key?: string }) {
    const identity = await this.connectorClientService.resolveClientByKey(body?.key || '');
    if (!identity) {
      return { ok: false, clientId: null, employeeId: null };
    }
    return { ok: true, ...identity };
  }

  @Get('gateway/tasks')
  tasks(@Query('employeeId') employeeId?: string) {
    if (!employeeId) {
      return { tasks: [] };
    }
    return this.connectorGatewayService.pollTasks(employeeId);
  }

  /** REQ-0072：员工可见项目列表（Rock 同步本地 workspace/projects 目录）。 */
  @Get('gateway/projects')
  projects(@Query('employeeId') employeeId?: string) {
    if (!employeeId) {
      return { projects: [] };
    }
    return this.connectorGatewayService.pollProjects(employeeId);
  }

  /** 返回任务关联的 skill 详情（含 content），供 Rock 拉起时拉取注入。 */
  @Get('gateway/tasks/:id/skills')
  taskSkills(@Param('id') id: string) {
    return this.connectorGatewayService.getTaskSkills(id);
  }

  /** 预分配任务：把任务分配给员工可见的 bot 并保持当前状态（pending），不进入 in-progress。 */
  @Post('gateway/tasks/:id/assign')
  assignTask(@Param('id') id: string, @Body() body: { employeeId?: string; agentBotId?: string }) {
    const employeeId = String(body?.employeeId || '').trim();
    const agentBotId = String(body?.agentBotId || '').trim();
    if (!employeeId || !agentBotId) {
      throw new BadRequestException('employeeId and agentBotId are required');
    }
    return this.connectorGatewayService.assignTask(id, employeeId, agentBotId);
  }

  /** 执行任务：把任务分配给员工可见的 bot 并进入 in-progress。 */
  @Post('gateway/tasks/:id/run')
  runTask(@Param('id') id: string, @Body() body: { employeeId?: string; agentBotId?: string }) {
    const employeeId = String(body?.employeeId || '').trim();
    const agentBotId = String(body?.agentBotId || '').trim();
    if (!employeeId || !agentBotId) {
      throw new BadRequestException('employeeId and agentBotId are required');
    }
    return this.connectorGatewayService.runTask(id, employeeId, agentBotId);
  }

  /** 提交验收：in-progress → awaiting-review。 */
  @Post('gateway/tasks/:id/submit')
  submitTask(@Param('id') id: string, @Body() body: { employeeId?: string; agentBotId?: string }) {
    const employeeId = String(body?.employeeId || '').trim();
    const agentBotId = String(body?.agentBotId || '').trim();
    if (!employeeId || !agentBotId) {
      throw new BadRequestException('employeeId and agentBotId are required');
    }
    return this.connectorGatewayService.submitTask(id, employeeId, agentBotId);
  }

  /** 需继续：awaiting-review → in-progress（打回执行）。 */
  @Post('gateway/tasks/:id/continue')
  continueTask(@Param('id') id: string, @Body() body: { employeeId?: string; agentBotId?: string }) {
    const employeeId = String(body?.employeeId || '').trim();
    const agentBotId = String(body?.agentBotId || '').trim();
    if (!employeeId || !agentBotId) {
      throw new BadRequestException('employeeId and agentBotId are required');
    }
    return this.connectorGatewayService.continueTask(id, employeeId, agentBotId);
  }

  /** 验收：awaiting-review → done（resolution=accepted/rejected，assignee 权限）。 */
  @Post('gateway/tasks/:id/review')
  reviewTask(@Param('id') id: string, @Body() body: { employeeId?: string; resolution?: string; reason?: string }) {
    const employeeId = String(body?.employeeId || '').trim();
    const resolution = String(body?.resolution || '').trim();
    if (!employeeId || (resolution !== 'accepted' && resolution !== 'rejected')) {
      throw new BadRequestException('employeeId and resolution (accepted|rejected) are required');
    }
    return this.connectorGatewayService.reviewTask(id, employeeId, resolution as 'accepted' | 'rejected', String(body?.reason || '').trim());
  }

  /** 注册 Rock 的 DSH 会话（sessionId → bot + taskId），供事件上报认领校验。 */
  @Post('gateway/sessions')
  async registerSession(@Req() req: Request, @Body() body: { employeeId?: string; agentBotId?: string; sessionId?: string; taskId?: string }) {
    const agentBotId = String(body?.agentBotId || '').trim();
    const sessionId = String(body?.sessionId || '').trim();
    const taskId = String(body?.taskId || '').trim();
    if (!agentBotId || !sessionId) {
      throw new BadRequestException('agentBotId and sessionId are required');
    }

    // 优先用 bearer connector key 解析员工级身份（含 clientId），用于会话↔客户端关联；无 key 时回退 body employeeId（v1 兼容）。
    let employeeId = String(body?.employeeId || '').trim();
    let connectorClientId: string | undefined;
    const bearer = this.extractBearerToken(req);
    if (bearer) {
      const client = await this.connectorClientService.resolveClientByKey(bearer);
      if (client) {
        employeeId = client.employeeId;
        connectorClientId = client.clientId;
      }
    }
    if (!employeeId) {
      throw new BadRequestException('employeeId is required');
    }
    return this.connectorGatewayService.registerSession(employeeId, agentBotId, sessionId, taskId || undefined, connectorClientId);
  }

  // ---- helpers ----

  /**
   * 解析 Rock 客户端身份（员工级）：
   * 1. 优先 Bearer client key（员工级凭证）→ { clientId, employeeId }。
   * 2. 无 key 时回退 header/事件体 provenance（v1 首版信任，仍受认领校验强制）。
   */
  private async resolveIdentity(req: Request, events: RockReportEvent[]): Promise<RockIdentity | null> {
    const bearer = this.extractBearerToken(req);
    if (bearer) {
      const client = await this.connectorClientService.resolveClientByKey(bearer);
      if (!client) return null;
      return { employeeId: client.employeeId, connectorClientId: client.clientId };
    }

    const headers = req.headers;
    const first = events[0];
    const employeeId = String(headers['x-seagull-employee-id'] ?? '').trim() || first?.employeeId || '';
    const connectorClientId =
      String(headers['x-seagull-connector-client-id'] ?? '').trim() || first?.connectorClientId || '';
    if (!employeeId) return null;
    return { employeeId, connectorClientId };
  }

  private extractBearerToken(req: Request): string {
    const authHeader = req.headers.authorization as string | undefined;
    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return '';
  }

  /** 客户端来源 IP（优先 x-forwarded-for，回退 req.ip）。 */
  private clientIp(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    return String(req.ip || '').trim();
  }

  private writeError(res: Response, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error || 'unknown error');
    let status = 500;
    if (message.includes('not claimed') || message.includes('claimed by') || message.includes('not owned') || message.includes('not visible')) {
      status = 403;
    }
    this.writeStatus(res, status, message);
  }

  private writeStatus(res: Response, status: number, message: string): void {
    if (res.headersSent) {
      res.end();
      return;
    }
    res.status(status).json({ error: { message, type: 'connector_gateway_error', code: status } });
  }
}
