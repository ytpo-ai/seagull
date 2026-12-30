import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, isValidObjectId } from 'mongoose';
import { AIModel, resolveProviderEndpoints, WireProtocol } from '@libs/contracts';
import { SeatClaim, SeatClaimDocument } from '../../../schemas/seat-claim.schema';
import { Agent, AgentDocument } from '../../../schemas/agent.schema';
import { AgentRole, AgentRoleDocument } from '../../../schemas/agent-role.schema';
import { Provider, ProviderDocument } from '../../../schemas/provider.schema';
import { ConnectorSession, ConnectorSessionDocument } from '../../../schemas/connector-session.schema';
import { AgentSession, AgentSessionDocument } from '../../../schemas/agent-session.schema';
import { LlmLog, LlmLogDocument } from '../../../schemas/llm-log.schema';
import { Employee, EmployeeDocument, EmployeeType } from '../../../../../../src/shared/schemas/employee.schema';
import { InternalApiClient } from '../../tools/internal-api-client.service';

/** 不可解绑原因（REQ-0279，派生属性，不落库）。 */
export type UnbindBlocker = 'creator-bound' | 'has-session-history';

export interface SeatClaimInfo {
  agentBotId: string;
  employeeId: string;
  claimedAt: string;
  /** 绑定来源：creator=创建者默认绑定 / claim=普通认领。历史数据缺省视为 claim。 */
  boundBy: 'creator' | 'claim';
  /** 是否可解绑（派生）：无 blocker 时为 true。 */
  canUnbind: boolean;
  /** 不可解绑原因列表；为空表示可解绑。 */
  unbindBlockers: UnbindBlocker[];
  /** Human-readable bot name resolved from the agent; absent when the agent is unavailable. */
  name?: string;
  /** bot 工号（如 B0004）：稳定身份键。 */
  no?: string;
  /** Human-readable role name resolved from the agent's role; absent when the role is unavailable. */
  role?: string;
  /** Upstream LLM route for display; absent when the agent has no model. */
  model?: BotModelInfo;
  /** Owning project id; absent/empty means a global (project-less) bot. */
  projectId?: string;
}

/** Display summary of a bot's upstream LLM route (provider + model id + display name). */
export interface BotModelInfo {
  provider?: string;
  model?: string;
  name?: string;
  /** Wire 协议列表（绑定渠道 endpoints 的 keys）；缺省/空表示无可用协议（如 gemini 仅出站）。 */
  supportedProtocols?: WireProtocol[];
  /** bot 默认推理等级（`agent.model.reasoning`，缺省表示未配置）。 */
  reasoning?: AIModel['reasoning'];
}

/** One employee's dedicated (exclusive) assistant bot, resolved for the Rock workbench. */
export interface AssistantInfo {
  agentBotId: string;
  name?: string;
  /** bot 工号（如 B0004）：稳定身份键。 */
  no?: string;
  role?: string;
  /** Upstream LLM route for display; absent when the agent has no model. */
  model?: BotModelInfo;
  /** Owning project id; absent/empty means a global (project-less) bot. */
  projectId?: string;
}

/** One employee-visible execution bot for the task-assignment picker (专属助理 + 认领 bot). */
export interface VisibleBotInfo {
  agentBotId: string;
  name?: string;
  role?: string;
  /** Bot origin: dedicated assistant or claimed bot. */
  source: 'assistant' | 'claimed';
}

/**
 * 认领模型领域服务（D-033）：
 * - 排他性：agentBotId 唯一，重复认领冲突仲裁（唯一索引 + 显式冲突检测）。
 * - 长期绑定：认领持久化，员工离线不自动释放；换人走显式 release/handoff。
 * - 认领校验：assertClaimedBy 供事件/LLM 链路强制「只有认领者能以该 bot 身份上报」。
 */
@Injectable()
export class SeatClaimService {
  private readonly logger = new Logger(SeatClaimService.name);

  constructor(
    @InjectModel(SeatClaim.name) private readonly seatClaimModel: Model<SeatClaimDocument>,
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
    @InjectModel(AgentRole.name) private readonly agentRoleModel: Model<AgentRoleDocument>,
    @InjectModel(Employee.name) private readonly employeeModel: Model<EmployeeDocument>,
    @InjectModel(Provider.name) private readonly providerModel: Model<ProviderDocument>,
    private readonly internalApiClient: InternalApiClient,
    @InjectModel(ConnectorSession.name) private readonly connectorSessionModel: Model<ConnectorSessionDocument>,
    @InjectModel(AgentSession.name) private readonly agentSessionModel: Model<AgentSessionDocument>,
    @InjectModel(LlmLog.name) private readonly llmLogModel: Model<LlmLogDocument>,
  ) {}

  /** 认领（排他）：同一员工重复认领幂等；不同员工认领已被占的 bot 抛冲突。 */
  async claim(
    agentBotId: string,
    employeeId: string,
    options?: { boundBy?: 'creator' | 'claim' },
  ): Promise<SeatClaimInfo> {
    // REQ-0279：bot 级「是否可认领」门槛（claimable=false 禁止认领）。
    await this.assertBotClaimable(agentBotId);
    // REQ-0165：属于项目 P 的 bot 只能被 P 的成员认领，非项目成员拒绝。
    await this.assertEmployeeCanClaim(agentBotId, employeeId);

    const existing = await this.seatClaimModel.findOne({ agentBotId }).exec();
    if (existing) {
      if (existing.employeeId === employeeId) {
        return this.attachUnbindState(this.toInfo(existing));
      }
      throw new ConflictException(
        `Seat already claimed by employee '${existing.employeeId}' for bot '${agentBotId}'`,
      );
    }

    try {
      const doc = await this.seatClaimModel.create({
        agentBotId,
        employeeId,
        claimedAt: new Date().toISOString(),
        boundBy: options?.boundBy === 'creator' ? 'creator' : 'claim',
      });
      this.logger.log(`Seat claimed: bot=${agentBotId} employee=${employeeId}`);
      return this.attachUnbindState(this.toInfo(doc));
    } catch (error) {
      if (this.isDuplicateKey(error)) {
        // 并发认领竞争：唯一索引兜底，回读后按排他仲裁。
        const winner = await this.seatClaimModel.findOne({ agentBotId }).exec();
        if (winner?.employeeId === employeeId) {
          return this.attachUnbindState(this.toInfo(winner));
        }
        throw new ConflictException(
          `Seat already claimed by employee '${winner?.employeeId ?? 'unknown'}' for bot '${agentBotId}'`,
        );
      }
      throw error;
    }
  }

  /** 释放认领（仅认领员工可释放；creator 绑定 / 已有会话历史时不可解绑）。 */
  async release(agentBotId: string, employeeId: string): Promise<void> {
    const existing = await this.seatClaimModel.findOne({ agentBotId }).exec();
    if (!existing) {
      return;
    }
    if (existing.employeeId !== employeeId) {
      throw new ForbiddenException(
        `Seat '${agentBotId}' is claimed by '${existing.employeeId}', not '${employeeId}'`,
      );
    }
    if (existing.boundBy === 'creator') {
      throw new ForbiddenException(
        `Bot '${agentBotId}' cannot be released: creator-bound`,
      );
    }
    if (await this.hasSessionHistory(agentBotId)) {
      throw new ForbiddenException(
        `Bot '${agentBotId}' cannot be released: has-session-history, use handoff instead`,
      );
    }
    await existing.deleteOne();
    this.logger.log(`Seat released: bot=${agentBotId} employee=${employeeId}`);
  }

  /** 显式交接（换人）：from 认领员工 → to 新员工，原子条件更新防并发。 */
  async handoff(agentBotId: string, fromEmployeeId: string, toEmployeeId: string): Promise<SeatClaimInfo> {
    const updated = await this.seatClaimModel
      .findOneAndUpdate(
        { agentBotId, employeeId: fromEmployeeId },
        {
          $set: {
            employeeId: toEmployeeId,
            claimedAt: new Date().toISOString(),
            // 交接后归属新认领者，不再属于 creator 默认绑定。
            boundBy: 'claim',
          },
        },
        { new: true },
      )
      .exec();

    if (!updated) {
      const existing = await this.seatClaimModel.findOne({ agentBotId }).exec();
      if (!existing) {
        throw new NotFoundException(`Seat not found: ${agentBotId}`);
      }
      throw new ConflictException(
        `Seat '${agentBotId}' is claimed by '${existing.employeeId}', not '${fromEmployeeId}'`,
      );
    }

    this.logger.log(
      `Seat handed off: bot=${agentBotId} from=${fromEmployeeId} to=${toEmployeeId}`,
    );
    return this.attachUnbindState(this.toInfo(updated));
  }

  /** 员工认领的 bot 列表（下发认领关系给 Rock 用）。 */
  async listByEmployee(employeeId: string): Promise<SeatClaimInfo[]> {
    const docs = await this.seatClaimModel.find({ employeeId }).sort({ claimedAt: 1 }).lean().exec();
    const enriched = await this.enrichList(docs.map((doc) => this.toInfo(doc)));
    return Promise.all(enriched.map((info) => this.attachUnbindState(info)));
  }

  /**
   * 该 bot 是否已有会话/调用历史（REQ-0279）：connector_sessions(agentId)
   * ∪ agent_sessions(ownerType=agent, ownerId) ∪ llm_logs(agentBotId|agentId) 任一存在即 true。
   */
  async hasSessionHistory(agentBotId: string): Promise<boolean> {
    const ids = await this.resolveHistoryMatchIds(agentBotId);
    const [connectorSession, agentSession, llmLog] = await Promise.all([
      this.connectorSessionModel.exists({ agentId: { $in: ids } }),
      this.agentSessionModel.exists({ ownerType: 'agent', ownerId: { $in: ids } }),
      this.llmLogModel.exists({
        $or: [
          { agentBotId: { $in: ids } },
          { agentId: { $in: ids } },
        ],
      }),
    ]);
    return Boolean(connectorSession || agentSession || llmLog);
  }

  /** 员工的专属助理 bot（D-035）：员工 → exclusiveAssistantAgentId → Agent 名称/角色。 */
  async listAssistants(employeeId: string): Promise<AssistantInfo[]> {
    const employee = await this.employeeModel
      .findOne({ id: employeeId, type: EmployeeType.HUMAN })
      .select({ exclusiveAssistantAgentId: 1 })
      .lean()
      .exec();
    const agentBotId = employee?.exclusiveAssistantAgentId;
    if (!agentBotId) return [];

    const agent = await this.findAgentByBotId(agentBotId);
    if (!agent) return [];

    const role = agent.roleId
      ? await this.agentRoleModel.findOne({ id: agent.roleId }).lean().exec()
      : null;
    const provider = agent.model === undefined ? null : await this.resolveProvider(agent.model);
    return [{
      agentBotId,
      ...agent.name === undefined ? {} : { name: agent.name },
      ...nonEmpty(agent.no) ? { no: agent.no } : {},
      ...role?.name === undefined ? {} : { role: role.name },
      ...agent.model === undefined ? {} : { model: this.toModelInfo(agent.model, provider) },
      ...nonEmpty(agent.projectId) ? { projectId: agent.projectId } : {},
    }];
  }

  /** 员工 onboarding 状态（REQ-011）：经根后端 `employee_onboarding` 读取；无记录返回 null。 */
  async getOnboarding(employeeId: string): Promise<{ status?: string } | null> {
    return this.internalApiClient.getEmployeeOnboarding(employeeId);
  }

  /** 员工可见的执行 bot（专属助理 + 认领 bot），供「任务分配」下拉选择。 */
  async listVisibleBots(employeeId: string): Promise<VisibleBotInfo[]> {
    const [claims, assistants] = await Promise.all([
      this.listByEmployee(employeeId),
      this.listAssistants(employeeId),
    ]);
    return [
      ...assistants.map((a): VisibleBotInfo => ({
        agentBotId: a.agentBotId,
        ...(a.name === undefined ? {} : { name: a.name }),
        ...(a.role === undefined ? {} : { role: a.role }),
        source: 'assistant',
      })),
      ...claims.map((c): VisibleBotInfo => ({
        agentBotId: c.agentBotId,
        ...(c.name === undefined ? {} : { name: c.name }),
        ...(c.role === undefined ? {} : { role: c.role }),
        source: 'claimed',
      })),
    ];
  }

  /**
   * 员工可见的执行 bot id 集合（认领 bot ∪ 专属助理 ∪ AI 代理 agent），
   * 供 ConnectorGateway 反向推送任务（pollTasks）确定 owner 过滤集合。去重并过滤空值。
   */
  async listEmployeeBotIds(employeeId: string): Promise<string[]> {
    const claims = await this.listByEmployee(employeeId);
    const claimed = claims.map((claim) => claim.agentBotId);

    const employee = await this.employeeModel
      .findOne({ id: employeeId, type: EmployeeType.HUMAN })
      .select({ exclusiveAssistantAgentId: 1, aiProxyAgentId: 1 })
      .lean()
      .exec();

    const bound = [employee?.exclusiveAssistantAgentId, employee?.aiProxyAgentId]
      .filter((id): id is string => Boolean(id));

    return [...new Set([...claimed, ...bound])];
  }

  /**
   * 解析 bot 标识到规范公开 id：接受云端内部 `id`/`_id`，也接受对外工号 `no`（如 `B0005`）。
   * REQ-0211/0214 后执行器 base_url 用 `no`，云端端点需同时接受两种标识再校验 ownership。
   * @returns 规范公开 id（`id` 字段，缺省 Mongo `_id`），无匹配返回 null。
   */
  async resolveAgentIdByIdentifier(identifier: string): Promise<string | null> {
    const normalized = String(identifier || '').trim();
    if (!normalized) return null;
    const byId = await this.findAgentByBotId(normalized);
    if (byId) return this.publicAgentId(byId);
    const byNo = await this.agentModel.findOne({ no: normalized }).lean().exec();
    if (byNo) return this.publicAgentId(byNo);
    return null;
  }

  /** 全部认领关系（UI 渲染占用状态用）。 */
  async listAll(): Promise<SeatClaimInfo[]> {
    const docs = await this.seatClaimModel.find().sort({ claimedAt: 1 }).lean().exec();
    return Promise.all(docs.map((doc) => this.attachUnbindState(this.toInfo(doc))));
  }

  /** 按 bot 查认领关系（任务路由用）。 */
  async findByBot(agentBotId: string): Promise<SeatClaimInfo | null> {
    const doc = await this.seatClaimModel.findOne({ agentBotId }).lean().exec();
    return doc ? this.toInfo(doc) : null;
  }

  /** 任务路由：owner=agentBotId → 认领员工 employeeId。 */
  async resolveEmployeeByBot(agentBotId: string): Promise<string | null> {
    const claim = await this.findByBot(agentBotId);
    return claim?.employeeId ?? null;
  }

  /** 认领校验（REQ-003）：该 agent bot 确由该员工认领，否则 403。 */
  async assertClaimedBy(agentBotId: string, employeeId: string): Promise<void> {
    if (!employeeId) {
      throw new ForbiddenException(`Missing claiming employee for bot '${agentBotId}'`);
    }
    const claim = await this.findByBot(agentBotId);
    if (!claim) {
      throw new ForbiddenException(`Bot '${agentBotId}' is not claimed`);
    }
    if (claim.employeeId !== employeeId) {
      throw new ForbiddenException(
        `Bot '${agentBotId}' is claimed by '${claim.employeeId}', not '${employeeId}'`,
      );
    }
  }

  /** 归属校验（REQ-0226，report 专用）：员工可上报的 bot = 认领 bot ∪ 专属助理 ∪ aiProxy。 */
  async assertOwnedBy(agentBotId: string, employeeId: string): Promise<void> {
    const botIds = await this.listEmployeeBotIds(employeeId);
    if (!botIds.includes(agentBotId)) {
      throw new ForbiddenException(`Bot '${agentBotId}' is not owned by employee '${employeeId}'`);
    }
  }

  // ---- helpers ----

  /** REQ-0279：bot 级「是否可认领」门槛；存量无 claimable 字段视为 true。 */
  private async assertBotClaimable(agentBotId: string): Promise<void> {
    const agent = await this.findAgentByBotId(agentBotId);
    if (agent && agent.claimable === false) {
      throw new ForbiddenException('Bot is not claimable');
    }
  }

  /** 派生「是否可解绑」：叠加 boundBy=creator 与 hasSessionHistory 两类拦截原因。 */
  private async attachUnbindState(info: SeatClaimInfo): Promise<SeatClaimInfo> {
    const blockers: UnbindBlocker[] = [];
    if (info.boundBy === 'creator') blockers.push('creator-bound');
    if (await this.hasSessionHistory(info.agentBotId)) blockers.push('has-session-history');
    return {
      ...info,
      canUnbind: blockers.length === 0,
      unbindBlockers: blockers,
    };
  }

  /** 历史记录匹配 id 集合：覆盖 bot 公开 id 与 Mongo _id。 */
  private async resolveHistoryMatchIds(agentBotId: string): Promise<string[]> {
    const ids = new Set<string>();
    if (agentBotId) ids.add(agentBotId);
    const agent = await this.findAgentByBotId(agentBotId);
    if (agent) {
      if (agent.id) ids.add(agent.id);
      const objectId = this.objectIdOf(agent);
      if (objectId) ids.add(objectId);
    }
    return [...ids];
  }

  /**
   * REQ-0165 绑定约束：项目专属 bot 只能被该项目成员认领。
   * 全局 bot（无 projectId）跳过校验。
   */
  private async assertEmployeeCanClaim(agentBotId: string, employeeId: string): Promise<void> {
    if (!employeeId) return;

    const agent = await this.findAgentByBotId(agentBotId);
    const projectId = agent?.projectId;
    if (!projectId) return;

    const projects = await this.internalApiClient.listProjects(employeeId);
    const isMember = projects.some((p) => p.id === projectId);
    if (!isMember) {
      throw new ForbiddenException(
        `Employee '${employeeId}' is not a member of project '${projectId}', cannot claim bot '${agentBotId}'`,
      );
    }
  }

  /**
   * Attach each claimed bot's display name and role name to the claim list.
   * The seat claim stores only the agent id, so the Rock workbench renders
   * `agentBotId` as the fallback name and no role without this join.
   */
  private async enrichList(infos: SeatClaimInfo[]): Promise<SeatClaimInfo[]> {
    if (infos.length === 0) return infos;

    const agentBotIds = infos.map((info) => info.agentBotId);
    const objectIds = agentBotIds.filter(isValidObjectId);
    const agents = await this.agentModel
      .find({
        $or: [
          { _id: { $in: objectIds } },
          { id: { $in: agentBotIds } },
        ],
      })
      .lean()
      .exec();

    const agentByBotId = new Map<string, { name?: string; no?: string; roleId?: string; model?: Agent['model']; projectId?: string }>();
    for (const agent of agents) {
      const entry = {
        name: agent.name,
        ...nonEmpty(agent.no) ? { no: agent.no } : {},
        roleId: agent.roleId,
        ...agent.model === undefined ? {} : { model: agent.model },
        ...nonEmpty(agent.projectId) ? { projectId: agent.projectId } : {},
      };
      const publicId = this.publicAgentId(agent);
      if (publicId) agentByBotId.set(publicId, entry);
      const objectId = this.objectIdOf(agent);
      if (objectId) agentByBotId.set(objectId, entry);
    }

    const roleIds = [...new Set(
      [...agentByBotId.values()]
        .map((entry) => entry.roleId)
        .filter((roleId): roleId is string => Boolean(roleId)),
    )];
    const [roles, providerMap] = await Promise.all([
      this.agentRoleModel.find({ id: { $in: roleIds } }).lean().exec(),
      this.loadProviders([...agentByBotId.values()]),
    ]);
    const roleNameByRoleId = new Map(roles.map((role) => [role.id, role.name]));

    return infos.map((info) => {
      const agent = agentByBotId.get(info.agentBotId);
      if (agent === undefined) return info;
      const role = agent.roleId === undefined ? undefined : roleNameByRoleId.get(agent.roleId);
      const provider = agent.model === undefined ? undefined : this.resolveProviderFromMap(agent.model, providerMap);
      return {
        ...info,
        ...agent.name === undefined ? {} : { name: agent.name },
        ...agent.no === undefined ? {} : { no: agent.no },
        ...role === undefined ? {} : { role },
        ...agent.model === undefined ? {} : { model: this.toModelInfo(agent.model, provider) },
        ...agent.projectId === undefined ? {} : { projectId: agent.projectId },
      };
    });
  }

  /** The stable public agent id (custom `id` field, else the Mongo object id). */
  private publicAgentId(agent: { id?: string; _id?: unknown }): string {
    if (agent.id) return agent.id;
    return this.objectIdOf(agent);
  }

  /** Resolve one agent by its public agent-bot id (`id` field or Mongo object id). */
  private async findAgentByBotId(agentBotId: string): Promise<(Agent & { _id?: unknown }) | null> {
    const lookup = isValidObjectId(agentBotId)
      ? { $or: [{ _id: agentBotId }, { id: agentBotId }] }
      : { id: agentBotId };
    return this.agentModel.findOne(lookup).lean().exec() as unknown as Promise<(Agent & { _id?: unknown }) | null>;
  }

  private objectIdOf(agent: { _id?: unknown }): string {
    const objectId = (agent as { _id?: { toString?: () => string } })._id;
    return objectId?.toString?.() || '';
  }

  private toInfo(doc: SeatClaimDocument | (SeatClaim & { _id?: unknown })): SeatClaimInfo {
    const boundBy = doc.boundBy === 'creator' ? 'creator' : 'claim';
    return {
      agentBotId: doc.agentBotId,
      employeeId: doc.employeeId,
      claimedAt: doc.claimedAt,
      boundBy,
      canUnbind: boundBy !== 'creator',
      unbindBlockers: boundBy === 'creator' ? ['creator-bound'] : [],
    };
  }

  /** Project an agent's LLM route + supported wire protocols into the display summary sent to Rock. */
  private toModelInfo(model: Agent['model'], provider?: Provider | null): BotModelInfo {
    const supportedProtocols = this.supportedProtocolsOfProvider(provider);
    return {
      provider: model.provider,
      model: model.model,
      name: model.name,
      ...supportedProtocols === undefined ? {} : { supportedProtocols },
      ...model.reasoning ? { reasoning: model.reasoning } : {},
    };
  }

  /** Derive the supported wire protocols from a provider's `endpoints` (fallback `type`+`baseUrl`). */
  private supportedProtocolsOfProvider(
    provider: Pick<Provider, 'type' | 'baseUrl' | 'endpoints'> | null | undefined,
  ): WireProtocol[] | undefined {
    if (provider === null || provider === undefined) return undefined;
    const endpoints = resolveProviderEndpoints(provider);
    const protocols = Object.keys(endpoints).filter(isWireProtocol);
    return protocols.length > 0 ? protocols : undefined;
  }

  /** Resolve one agent model's bound channel (by `providerId` first, then vendor key/preset/name). */
  private async resolveProvider(model: Agent['model']): Promise<Provider | null> {
    const providerMap = await this.loadProviders([{ model }]);
    return this.resolveProviderFromMap(model, providerMap);
  }

  /** Look up a provider for one model from a pre-loaded provider map. */
  private resolveProviderFromMap(
    model: Agent['model'],
    providerMap: ReadonlyMap<string, Provider>,
  ): Provider | undefined {
    for (const key of providerLookupKeys(model)) {
      const provider = providerMap.get(key);
      if (provider !== undefined) return provider;
    }
    return undefined;
  }

  /** Batch-load the providers referenced by a set of agent models (deduplicated). */
  private async loadProviders(
    entries: Array<{ model?: Agent['model'] }>,
  ): Promise<Map<string, Provider>> {
    const idValues = new Set<string>();
    const objectIdValues = new Set<string>();
    const keyValues = new Set<string>();
    for (const entry of entries) {
      if (entry.model === undefined) continue;
      const providerId = entry.model.providerId;
      if (providerId !== undefined && providerId.trim() !== '') {
        idValues.add(providerId.trim());
        if (isValidObjectId(providerId)) objectIdValues.add(providerId);
      }
      const key = String(entry.model.provider || '').trim().toLowerCase();
      if (key !== '') keyValues.add(key);
    }

    const map = new Map<string, Provider>();
    if (idValues.size > 0) {
      const docs = await this.providerModel.find({
        $or: [
          { id: { $in: [...idValues] } },
          ...(objectIdValues.size > 0 ? [{ _id: { $in: [...objectIdValues] } }] : []),
        ],
      }).lean().exec();
      for (const doc of docs) {
        const docId = String((doc as { id?: unknown }).id ?? '');
        if (docId !== '') map.set(`id:${docId}`, doc as unknown as Provider);
        // Legacy rows still carry their pre-migration Mongo object id.
        const legacyId = (doc as { _id?: unknown })._id;
        if (legacyId !== undefined) map.set(`id:${String(legacyId)}`, doc as unknown as Provider);
      }
    }
    if (keyValues.size > 0) {
      const keys = [...keyValues];
      const nameRegexes = keys.map((key) => new RegExp(`^${escapeRegex(key)}$`, 'i'));
      const docs = await this.providerModel.find({
        $or: [
          { presetKey: { $in: keys } },
          { name: { $in: nameRegexes } },
        ],
      }).lean().exec();
      for (const doc of docs) {
        const preset = String(doc.presetKey || '').toLowerCase();
        if (preset !== '') map.set(`key:${preset}`, doc as unknown as Provider);
        const name = String(doc.name || '').toLowerCase();
        if (name !== '') map.set(`key:${name}`, doc as unknown as Provider);
      }
    }
    return map;
  }

  private isDuplicateKey(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: number }).code === 11000
    );
  }
}

/** Whether a project id is present (empty/null/undefined mean a global bot). */
function nonEmpty(value: string | undefined): value is string {
  return typeof value === 'string' && value.length > 0;
}

/** Map keys used to resolve one model's bound channel (id first, then vendor key/preset/name). */
function providerLookupKeys(model: Agent['model']): string[] {
  const keys: string[] = [];
  const providerId = model.providerId?.trim();
  if (providerId !== undefined && providerId !== '') keys.push(`id:${providerId}`);
  const key = String(model.provider || '').trim().toLowerCase();
  if (key !== '') keys.push(`key:${key}`);
  return keys;
}

/** Whether a string is a recognized wire protocol key. */
function isWireProtocol(value: string): value is WireProtocol {
  return value === 'anthropic-messages' || value === 'openai-responses' || value === 'chat-completions';
}

/** Escape regex metacharacters so a vendor key can be matched literally. */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
