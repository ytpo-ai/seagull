import { Injectable, Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { Agent, AgentDocument } from '../../schemas/agent.schema';
import { AgentRole, AgentRoleDocument } from '../../schemas/agent-role.schema';
import { ConnectorSession, ConnectorSessionDocument } from '../../schemas/connector-session.schema';
import { MemoryRouterService } from '../memory/memory-router.service';
import { MemoryScope, MemoryTier } from '../memory/contracts/memory-provider.interface';
import { resolveContextLayers, resolveRoleTier } from './contracts/role-tier.resolver';
import type { RoleTier } from '../memory/memory-guardrail.service';
import type {
  CreateSessionInput,
  RoleContext,
  SessionInfo,
} from './contracts/agent-connector.interface';

/**
 * 外部 HTTP connector 的会话/上下文服务（AGENT_CONNECTOR_PROTOCOL.MD §4）。
 * - createSession 幂等（B3）：idempotencyKey 唯一，或 connectorType+agentId+scenario 复用未结束会话。
 * - getContext 组装 RoleContext（identity + memory + skills + tier + model）。
 */
@Injectable()
export class ConnectorSessionService {
  private readonly logger = new Logger(ConnectorSessionService.name);

  constructor(
    private readonly memoryRouter: MemoryRouterService,
    @InjectModel(ConnectorSession.name) private readonly connectorSessionModel: Model<ConnectorSessionDocument>,
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
    @InjectModel(AgentRole.name) private readonly agentRoleModel: Model<AgentRoleDocument>,
  ) {}

  async createSession(agentId: string, input: CreateSessionInput): Promise<SessionInfo> {
    const agent = await this.findAgent(agentId);
    if (!agent || agent.isActive === false) {
      throw new NotFoundException(`Agent not found or inactive: ${agentId}`);
    }

    // B3 幂等：优先按 idempotencyKey 复用；无 key 时按 connectorType+agentId+scenario 复用未结束会话
    const existing = await this.findExisting(agentId, input);
    if (existing) {
      return this.toSessionInfo(existing);
    }

    const role = await this.agentRoleModel.findOne({ id: agent.roleId }).lean().exec();
    const roleCode = String(role?.code || '').trim();
    const contextLayers = resolveContextLayers(input.scenario, input.startConfig);

    const doc = await this.connectorSessionModel.create({
      sessionId: randomUUID(),
      agentId,
      connectorType: input.connectorType,
      scenario: input.scenario,
      contextLayers,
      idempotencyKey: input.idempotencyKey,
      status: 'active',
    });

    return this.toSessionInfo(doc);
  }

  /** 注册 Rock 的 DSH 会话：sessionId 由 Rock 指定，agentId = 执行 bot（供 report() 认领校验）。taskId 关联工作队列任务；connectorClientId 关联发起会话的 Rock 客户端。 */
  async registerSession(
    agentId: string,
    sessionId: string,
    options?: { taskId?: string; connectorClientId?: string; employeeId?: string },
  ): Promise<SessionInfo> {
    const agent = await this.findAgent(agentId);
    if (!agent || agent.isActive === false) {
      throw new NotFoundException(`Agent not found or inactive: ${agentId}`);
    }
    const doc = await this.connectorSessionModel.create({
      sessionId,
      agentId,
      connectorType: 'rock',
      scenario: 'task-execution',
      contextLayers: [],
      status: 'active',
      ...(options?.taskId ? { taskId: options.taskId } : {}),
      ...(options?.connectorClientId ? { connectorClientId: options.connectorClientId } : {}),
      ...(options?.employeeId ? { employeeId: options.employeeId } : {}),
    });
    return this.toSessionInfo(doc);
  }

  /**
   * 幂等确保连接会话存在（report() 兜底）：chat / 专属助理直连会话未预注册时，
   * 按上报的 sessionId 建一条 connector_session，避免 gateway-reporter 事件被整批拒收。
   * 已存在（无论 agentId 是否一致）不覆盖，归属校验由后续 assertOwnedSession 兜底。
   */
  async ensureSession(
    agentId: string,
    sessionId: string,
    options?: { taskId?: string; connectorClientId?: string; employeeId?: string; scenario?: string },
  ): Promise<SessionInfo> {
    const doc = await this.connectorSessionModel
      .findOneAndUpdate(
        { sessionId },
        {
          $setOnInsert: {
            id: sessionId,
            sessionId,
            agentId,
            connectorType: 'rock',
            scenario: options?.scenario ?? 'chat',
            contextLayers: [],
            status: 'active',
            ...(options?.taskId ? { taskId: options.taskId } : {}),
            ...(options?.connectorClientId ? { connectorClientId: options.connectorClientId } : {}),
            ...(options?.employeeId ? { employeeId: options.employeeId } : {}),
          },
        },
        { upsert: true, new: true },
      )
      .exec();
    return this.toSessionInfo(doc);
  }

  async getContext(agentId: string, sessionId: string): Promise<RoleContext> {
    const session = await this.assertOwnedSession(agentId, sessionId);

    const agent = await this.findAgent(agentId);
    const role = await this.agentRoleModel.findOne({ id: agent?.roleId }).lean().exec();
    const roleCode = String(role?.code || '').trim();
    const tier = resolveRoleTier(roleCode);

    const identity = this.renderIdentity(agent, roleCode);
    const memory = await this.renderMemory(agent, tier);

    return {
      agentId,
      roleCode,
      tier,
      identity,
      memory,
      contextLayers: session.contextLayers,
      model: this.resolveModel(agent),
      skills: agent?.skills || [],
    };
  }

  async completeSession(agentId: string, sessionId: string): Promise<void> {
    await this.assertOwnedSession(agentId, sessionId);
    // 幂等：completed 后重复 complete 不报错
    await this.connectorSessionModel.updateOne(
      { sessionId, agentId },
      { $set: { status: 'completed' } },
    ).exec();
  }

  async findSession(sessionId: string): Promise<ConnectorSessionDocument | null> {
    return this.connectorSessionModel.findOne({ sessionId }).exec();
  }

  /** 事件上报/上下文读取前的归属校验（B4：A 的 key 不能读 B 的 session） */
  async assertOwnedSession(agentId: string, sessionId: string): Promise<ConnectorSessionDocument> {
    const session = await this.connectorSessionModel.findOne({ sessionId }).exec();
    if (!session) {
      throw new NotFoundException(`Session not found: ${sessionId}`);
    }
    if (session.agentId !== agentId) {
      throw new ForbiddenException(`Session does not belong to agent: ${agentId}`);
    }
    return session;
  }

  // ---- private helpers ----

  private async findExisting(agentId: string, input: CreateSessionInput): Promise<ConnectorSessionDocument | null> {
    if (input.idempotencyKey) {
      return this.connectorSessionModel
        .findOne({ idempotencyKey: input.idempotencyKey, agentId })
        .exec();
    }
    return this.connectorSessionModel
      .findOne({
        connectorType: input.connectorType,
        agentId,
        scenario: input.scenario,
        status: 'active',
      })
      .exec();
  }

  private toSessionInfo(session: ConnectorSessionDocument): SessionInfo {
    return {
      sessionId: session.sessionId,
      agentId: session.agentId,
      connectorType: session.connectorType,
      scenario: session.scenario,
      contextLayers: session.contextLayers,
    };
  }

  private renderIdentity(agent: AgentDocument | null, roleCode: string): string {
    if (!agent) return '';
    const systemPrompt = String(agent.systemPrompt || '').trim();
    const identity = systemPrompt || `我是 ${agent.name}，角色 ${roleCode || 'unknown'}。`;
    return [`[记忆·身份内核 v1]`, identity].join('\n');
  }

  private async renderMemory(agent: AgentDocument | null, tier: RoleTier): Promise<string> {
    if (!agent) return '';
    try {
      const agentId = String(agent.id || agent._id || '');
      const scopes: MemoryScope[] = [{ type: 'self', id: agentId }];
      const tiers: MemoryTier[] = ['core', 'semantic', 'episodic'];
      const recall = await this.memoryRouter.recall({
        agentId,
        scopes,
        tiers,
        query: '',
        keywords: [],
        topK: 5,
        maxTokens: 600,
        roleTier: tier,
      });
      if (recall.degraded || !recall.hits.length) return '';
      return this.renderMemoryBlock(recall.hits as Array<{ record: { kind?: string; provenance?: { refId?: string; runId?: string } }; score: number; content?: string }>);
    } catch (error) {
      this.logger.warn(`getContext memory recall failed: ${error instanceof Error ? error.message : String(error)}`);
      return '';
    }
  }

  private renderMemoryBlock(hits: Array<{ record: { kind?: string; provenance?: { refId?: string; runId?: string } }; score: number; content?: string }>): string {
    const lines = ['[记忆·相关经验]'];
    hits.forEach((hit, index) => {
      const content = String(hit.content || '').trim();
      if (!content) return;
      const kind = hit.record?.kind || 'fact';
      const refId = hit.record?.provenance?.refId || hit.record?.provenance?.runId || '';
      const source = refId ? `，来源 ${refId}` : '';
      lines.push(`${index + 1}. (${kind}, ${hit.score.toFixed(2)}${source}) ${content}`);
    });
    return lines.length > 1 ? lines.join('\n') : '';
  }

  private resolveModel(agent: AgentDocument | null): { providerId: string; modelId: string } {
    return {
      providerId: String(agent?.model?.providerId || agent?.model?.provider || ''),
      modelId: String(agent?.model?.id || agent?.model?.model || ''),
    };
  }

  private async findAgent(agentId: string): Promise<AgentDocument | null> {
    const normalized = String(agentId || '').trim();
    if (!normalized) return null;
    const lookup = isValidObjectId(normalized)
      ? { $or: [{ _id: normalized }, { id: normalized }] }
      : { id: normalized };
    return this.agentModel.findOne(lookup).exec();
  }
}
