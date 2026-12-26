import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { SeatClaimService, SeatClaimInfo } from '../seat-claim/seat-claim.service';
import { ConnectorSessionService } from '../connector-session.service';
import { ConnectorEventService } from '../connector-event.service';
import { WorkQueueService } from '../../work-queue/work-queue.service';
import { InternalApiClient } from '../../tools/internal-api-client.service';
import { AgentSession, AgentSessionDocument } from '../../../schemas/agent-session.schema';
import type { IngestResult } from '../contracts/connector-event.types';

/** Rock 出站上报的事件信封（gateway-reporter 冻结契约）。 */
export interface RockReportEvent {
  eventId: string;
  sessionId: string;
  type: string;
  timestamp: string;
  payload?: Record<string, unknown>;
  employeeId?: string;
  connectorClientId: string;
  relayed: true;
  /** 可选：事件归属的 agent bot id；chat 直连会话缺省时按 sessionId（= DSH 会话 id）兜底解析。 */
  agentBotId?: string;
}

/** Rock 上报时解析出的身份（员工级）。 */
export interface RockIdentity {
  employeeId: string;
  connectorClientId: string;
}

/**
 * ConnectorGateway 云端网关（REQ-002）：
 * - 接收上报：Rock 出站事件（relayed=true）→ 归属校验 → 复用 ConnectorEventService 路由。
 * - 下发认领关系：syncClaims 返回 { claims }（与 Rock seagull-identity 契约一致）。
 * - 反向推送任务：pollTasks 把归属员工的任务（含终态历史）下发；runTask 分配 bot 并进入 in-progress。
 */
@Injectable()
export class ConnectorGatewayService {
  private readonly logger = new Logger(ConnectorGatewayService.name);

  constructor(
    private readonly seatClaimService: SeatClaimService,
    private readonly connectorSessionService: ConnectorSessionService,
    private readonly connectorEventService: ConnectorEventService,
    private readonly workQueueService: WorkQueueService,
    private readonly internalApiClient: InternalApiClient,
    @InjectModel(AgentSession.name) private readonly agentSessionModel: Model<AgentSessionDocument>,
  ) {}

  /** 接收 Rock 出站上报：逐事件解析 bot → 归属校验 → 路由入库（eventId 幂等；单事件失败不阻断整批）。 */
  async report(events: RockReportEvent[], identity: RockIdentity): Promise<IngestResult> {
    const result: IngestResult = { accepted: 0, duplicates: 0, rejected: 0, eventIds: [] };

    for (const event of events) {
      if (!event?.eventId || !event?.type || !event?.sessionId) {
        result.rejected += 1;
        continue;
      }

      try {
        const session = await this.connectorSessionService.findSession(event.sessionId);
        const agentBotId = session
          ? session.agentId
          : await this.ensureSessionForReport(event, identity);
        // REQ-003/REQ-0226 归属校验：事件对应的 agent bot 确由该事件声明的员工「认领 / 专属助理 / aiProxy」持有。
        // 逐条用事件自身的 employeeId 校验；失败只拒本条、不 403 整批（避免缓冲里一条旧身份事件毒化整批上报）。
        const employeeId = event.employeeId ?? identity.employeeId;
        await this.seatClaimService.assertOwnedBy(agentBotId, employeeId);

        const sub = await this.connectorEventService.ingest(agentBotId, event.sessionId, [event], {
          employeeId,
          connectorClientId: event.connectorClientId,
          relayed: true,
        });

        result.accepted += sub.accepted;
        result.duplicates += sub.duplicates;
        result.rejected += sub.rejected;
        result.eventIds.push(...sub.eventIds);
      } catch (error) {
        // 单事件归属/入库失败仅拒绝该条，不阻断 gateway-reporter 整批（否则一条坏事件会永久卡住队列）。
        this.logger.warn(
          `report event rejected: sessionId=${event.sessionId} eventId=${event.eventId} reason=${this.errMsg(error)}`,
        );
        result.rejected += 1;
      }
    }

    return result;
  }

  /**
   * report() 兜底（REQ-0225/REQ-0226）：未预注册的 chat / 专属助理直连会话按 sessionId 幂等建
   * connector_session，避免 gateway-reporter 事件因 session 缺失被整批拒收。
   * agentBotId 解析优先级：事件自带 agentBotId → 已入库 agent_sessions.ownerId（llm-proxy 直通
   * 已归属）→ sessionId 兜底（chat 场景 DSH 会话 id 即 bot id 的历史约定）。
   */
  private async ensureSessionForReport(
    event: RockReportEvent,
    identity: RockIdentity,
  ): Promise<string> {
    const explicit = String(event.agentBotId || '').trim();
    const agentBotId = explicit
      || await this.resolveBotIdBySessionId(event.sessionId)
      || String(event.sessionId).trim();
    await this.connectorSessionService.ensureSession(agentBotId, event.sessionId, {
      employeeId: identity.employeeId,
      connectorClientId: identity.connectorClientId,
      scenario: 'chat',
    });
    this.logger.log(`ensureSessionForReport session=${event.sessionId} bot=${agentBotId}`);
    return agentBotId;
  }

  /** 由已入库的 agent_sessions 反查 bot id（llm-proxy 直通时已按 ownerId 归属会话）。 */
  private async resolveBotIdBySessionId(sessionId: string): Promise<string> {
    const session = await this.agentSessionModel
      .findOne({ id: sessionId })
      .select({ ownerId: 1 })
      .lean<Pick<AgentSession, 'ownerId'>>()
      .exec();
    return String(session?.ownerId || '').trim();
  }

  /** 下发认领关系：员工认领的 bot 列表（Rock seagull-identity 拉取）。 */
  async syncClaims(employeeId: string): Promise<{ claims: SeatClaimInfo[] }> {
    const claims = await this.seatClaimService.listByEmployee(employeeId);
    return { claims };
  }

  /** 反向推送任务：归属该员工（认领 bot ∪ 专属助理，或负责人为其）的工作队列条目 + 员工可见项目内的任务池（含 done 终态）。 */
  async pollTasks(employeeId: string): Promise<{ tasks: Array<Record<string, unknown>> }> {
    const botIds = await this.seatClaimService.listEmployeeBotIds(employeeId);
    const projectIds = await this.listVisibleProjectIds(employeeId);
    const [owned, pool] = await Promise.all([
      this.workQueueService.listForEmployee(botIds, employeeId),
      this.workQueueService.listPoolTasks(projectIds),
    ]);
    const tasks = [...owned, ...pool];
    const skillIds = tasks.flatMap((item) =>
      Array.isArray(item.skills)
        ? item.skills.filter((id): id is string => typeof id === 'string' && id.length > 0)
        : [],
    );
    const skillNames = await this.workQueueService.resolveSkillNames(skillIds);
    this.logger.log(
      `pollTasks employee=${employeeId} botIds=${botIds.join(',') || '(none)'} matched=${tasks.length}`,
    );
    return { tasks: tasks.map((item) => this.toTaskDto(item, skillNames)) };
  }

  /** 员工可见项目 id 列表；拉取失败时降级为空（任务池不显示，但不影响已归属任务下发）。 */
  private async listVisibleProjectIds(employeeId: string): Promise<string[]> {
    try {
      const projects = await this.internalApiClient.listProjects(employeeId);
      return projects.map((p) => p.id);
    } catch (error) {
      this.logger.warn(
        `pollTasks listProjects failed for employee=${employeeId}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    }
  }

  /** 员工可见项目列表（REQ-0072 / REQ-0080 / REQ-0239）：供 Rock 同步本地 workspace/projects 目录（含 slug 作为目录名 + botAuthKey）。 */
  async pollProjects(employeeId: string): Promise<{ projects: Array<{ id: string; name: string; slug?: string; botAuthKey?: string }> }> {
    const [projects, secrets] = await Promise.all([
      this.internalApiClient.listProjects(employeeId),
      this.internalApiClient.listProjectSecrets(employeeId),
    ]);
    const keyById = new Map(secrets.map((s) => [s.id, s.botAuthKey]));
    const projectsWithKey = projects.map((p) => ({
      ...p,
      ...(keyById.has(p.id) ? { botAuthKey: keyById.get(p.id)! } : {}),
    }));
    this.logger.log(`pollProjects employee=${employeeId} matched=${projectsWithKey.length}`);
    return { projects: projectsWithKey };
  }

  /** 返回任务关联的 skill 详情（含 content），供 Rock 拉起时拉取注入。 */
  async getTaskSkills(taskId: string): Promise<Array<{
    id: string; name: string; slug: string; description: string; content?: string;
  }>> {
    return this.workQueueService.getTaskSkills(taskId);
  }

  /** 预分配任务：把任务分配给员工可见的 bot，保持当前状态（pending）并写 executorId（越权 bot 抛 403）。 */
  async assignTask(taskId: string, employeeId: string, agentBotId: string): Promise<Record<string, unknown>> {
    const botIds = await this.seatClaimService.listEmployeeBotIds(employeeId);
    if (!botIds.includes(agentBotId)) {
      throw new ForbiddenException(`Bot '${agentBotId}' is not visible to employee '${employeeId}'`);
    }
    const item = await this.workQueueService.assign(taskId, agentBotId);
    this.logger.log(`assignTask task=${taskId} employee=${employeeId} bot=${agentBotId}`);
    return this.toTaskDto(item, await this.skillNamesFor(item.skills));
  }

  /** 执行任务：把任务分配给员工可见的 bot 并进入 in-progress（越权 bot 抛 403）。 */
  async runTask(taskId: string, employeeId: string, agentBotId: string): Promise<Record<string, unknown>> {
    const botIds = await this.seatClaimService.listEmployeeBotIds(employeeId);
    if (!botIds.includes(agentBotId)) {
      throw new ForbiddenException(`Bot '${agentBotId}' is not visible to employee '${employeeId}'`);
    }
    const item = await this.workQueueService.run(taskId, agentBotId);
    this.logger.log(`runTask task=${taskId} employee=${employeeId} bot=${agentBotId}`);
    return this.toTaskDto(item, await this.skillNamesFor(item.skills));
  }

  /** 提交验收：in-progress → awaiting-review（执行 bot 所属员工提交；越权 bot 抛 403）。 */
  async submitTask(taskId: string, employeeId: string, agentBotId: string): Promise<Record<string, unknown>> {
    const botIds = await this.seatClaimService.listEmployeeBotIds(employeeId);
    if (!botIds.includes(agentBotId)) {
      throw new ForbiddenException(`Bot '${agentBotId}' is not visible to employee '${employeeId}'`);
    }
    const item = await this.workQueueService.submit(taskId, agentBotId);
    this.logger.log(`submitTask task=${taskId} employee=${employeeId} bot=${agentBotId}`);
    return this.toTaskDto(item, await this.skillNamesFor(item.skills));
  }

  /** 需继续：awaiting-review → in-progress（打回执行；越权 bot 抛 403）。 */
  async continueTask(taskId: string, employeeId: string, agentBotId: string): Promise<Record<string, unknown>> {
    const botIds = await this.seatClaimService.listEmployeeBotIds(employeeId);
    if (!botIds.includes(agentBotId)) {
      throw new ForbiddenException(`Bot '${agentBotId}' is not visible to employee '${employeeId}'`);
    }
    const item = await this.workQueueService.continue(taskId, agentBotId);
    this.logger.log(`continueTask task=${taskId} employee=${employeeId} bot=${agentBotId}`);
    return this.toTaskDto(item, await this.skillNamesFor(item.skills));
  }

  /** 验收：把任务 accepted/rejected（assignee 权限由 workQueueService.assertAssignee 强制）。 */
  async reviewTask(
    taskId: string,
    employeeId: string,
    resolution: 'accepted' | 'rejected',
    reason = '',
  ): Promise<Record<string, unknown>> {
    const item = resolution === 'accepted'
      ? await this.workQueueService.accept(taskId, employeeId, reason)
      : await this.workQueueService.reject(taskId, employeeId, reason);
    this.logger.log(`reviewTask task=${taskId} employee=${employeeId} resolution=${resolution}`);
    return this.toTaskDto(item, await this.skillNamesFor(item.skills));
  }

  /** 注册 Rock 的 DSH 会话（sessionId → bot + taskId），供 report() 认领校验（越权 bot 抛 403）。 */
  async registerSession(
    employeeId: string,
    agentBotId: string,
    sessionId: string,
    taskId?: string,
    connectorClientId?: string,
  ): Promise<Record<string, unknown>> {
    const botIds = await this.seatClaimService.listEmployeeBotIds(employeeId);
    if (!botIds.includes(agentBotId)) {
      throw new ForbiddenException(`Bot '${agentBotId}' is not visible to employee '${employeeId}'`);
    }
    await this.connectorSessionService.registerSession(agentBotId, sessionId, { taskId, connectorClientId, employeeId });
    this.logger.log(`registerSession session=${sessionId} bot=${agentBotId} task=${taskId || '(none)'} employee=${employeeId} client=${connectorClientId || '(none)'}`);
    return { sessionId, agentId: agentBotId, ...(taskId ? { taskId } : {}) };
  }

  /** 解析单个任务条目的 skill id → name 映射（供 toTaskDto 展示技能名）。 */
  private async skillNamesFor(skills?: string[] | null): Promise<Map<string, string>> {
    const skillIds = Array.isArray(skills)
      ? skills.filter((id): id is string => typeof id === 'string' && id.length > 0)
      : [];
    return this.workQueueService.resolveSkillNames(skillIds);
  }

  /** 工作队列条目 → Rock 任务面板 DTO。 */
  private toTaskDto(
    item: {
      id: string;
      type: string;
      number?: string;
      title: string;
      description: string;
      status: string;
      executorId?: string | null;
      assignee?: string;
      projectId?: string;
      parentId?: string;
      planId?: string;
      groupSlug?: string;
      resolution?: string;
      isBlocked?: boolean;
      blockReason?: string;
      priority?: string;
      dueAt?: string;
      tags?: string[];
      skills?: string[];
      history?: Array<{
        from: string;
        to: string;
        action: string;
        at: string;
        source?: string;
        actorType?: string;
        actorId?: string;
        note?: string;
        status?: string;
      }>;
      createdAt?: Date | string;
    },
    skillNames: Map<string, string>,
  ): Record<string, unknown> {
    const skills = (Array.isArray(item.skills) ? item.skills : [])
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
      .map((id) => ({ id, name: skillNames.get(id) ?? id }));
    const history = (Array.isArray(item.history) ? item.history : []).map((h) => ({
      from: h.from,
      to: h.to,
      action: h.action,
      at: h.at,
      ...(h.source ? { source: h.source } : {}),
      ...(h.actorType ? { actorType: h.actorType } : {}),
      ...(h.actorId !== undefined ? { actorId: h.actorId } : {}),
      ...(h.note !== undefined ? { note: h.note } : {}),
      ...(h.status ? { status: h.status } : {}),
    }));
    return {
      id: item.id,
      type: item.type,
      ...(item.number ? { number: item.number } : {}),
      title: item.title,
      description: item.description,
      status: item.status,
      executorId: item.executorId,
      assignee: item.assignee,
      projectId: item.projectId,
      parentId: item.parentId,
      planId: item.planId,
      ...(item.groupSlug ? { groupSlug: item.groupSlug } : {}),
      ...(item.resolution ? { resolution: item.resolution } : {}),
      ...(item.isBlocked ? { isBlocked: item.isBlocked } : {}),
      ...(item.blockReason ? { blockReason: item.blockReason } : {}),
      ...(item.priority ? { priority: item.priority } : {}),
      ...(item.dueAt ? { dueAt: item.dueAt } : {}),
      ...(Array.isArray(item.tags) && item.tags.length > 0 ? { tags: item.tags } : {}),
      ...(skills.length > 0 ? { skills } : {}),
      ...(history.length > 0 ? { history } : {}),
      ...(item.createdAt ? { createdAt: new Date(item.createdAt).toISOString() } : {}),
    };
  }

  private errMsg(error: unknown): string {
    return error instanceof Error ? error.message : String(error || 'unknown');
  }
}
