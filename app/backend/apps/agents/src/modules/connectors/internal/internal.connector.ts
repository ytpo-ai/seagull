import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { Agent, AgentDocument } from '../../../schemas/agent.schema';
import { AgentRole, AgentRoleDocument } from '../../../schemas/agent-role.schema';
import {
  AgentConnector,
  ConnectorTransport,
  CreateSessionInput,
  RoleContext,
  SessionInfo,
} from '../contracts/agent-connector.interface';
import { resolveContextLayers, resolveRoleTier } from '../contracts/role-tier.resolver';

interface InternalSessionRecord {
  sessionId: string;
  agentId: string;
  scenario: string;
  contextLayers: string[];
  roleCode: string;
  tier: RoleContext['tier'];
  model: { providerId: string; modelId: string };
}

/**
 * 内建 connector（D-002）：现有 runtime 降级为 Seagull 自己的一个 connector。
 * transport = 'in-process'，进程内直接方法调用。
 * 首版聚焦「接口形态 + 会话创建/上下文拉取」；完整 runtime 执行链路（startExecution/subscribeEvents）后续适配。
 */
@Injectable()
export class InternalConnector implements AgentConnector {
  readonly id = 'internal';
  readonly transport: ConnectorTransport = 'in-process';

  private readonly sessions = new Map<string, InternalSessionRecord>();

  constructor(
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
    @InjectModel(AgentRole.name) private readonly agentRoleModel: Model<AgentRoleDocument>,
  ) {}

  async createSession(input: CreateSessionInput): Promise<SessionInfo> {
    const agent = await this.findAgent(input.agentId);
    if (!agent) {
      throw new NotFoundException(`Agent not found: ${input.agentId}`);
    }

    const role = await this.agentRoleModel.findOne({ id: agent.roleId }).lean().exec();
    const roleCode = String(role?.code || '').trim();
    const tier = resolveRoleTier(roleCode);
    const contextLayers = resolveContextLayers(input.scenario, input.startConfig);
    const sessionId = randomUUID();
    const model = this.resolveModel(agent, input.model);

    this.sessions.set(sessionId, {
      sessionId,
      agentId: input.agentId,
      scenario: input.scenario,
      contextLayers,
      roleCode,
      tier,
      model,
    });

    return {
      sessionId,
      agentId: input.agentId,
      connectorType: this.id,
      scenario: input.scenario,
      contextLayers,
    };
  }

  async getContext(sessionId: string): Promise<RoleContext> {
    const record = this.sessions.get(sessionId);
    if (!record) {
      throw new NotFoundException(`Session not found: ${sessionId}`);
    }

    const agent = await this.findAgent(record.agentId);
    const identity = agent
      ? (String(agent.systemPrompt || '').trim() || `${agent.name}（${record.roleCode}）`.trim())
      : '';

    return {
      agentId: record.agentId,
      roleCode: record.roleCode,
      tier: record.tier,
      identity,
      memory: '',
      contextLayers: record.contextLayers,
      model: record.model,
      skills: agent?.skills || [],
    };
  }

  async completeSession(sessionId: string): Promise<void> {
    this.sessions.delete(sessionId);
  }

  // ---- private helpers ----

  private async findAgent(agentId: string): Promise<AgentDocument | null> {
    const normalized = String(agentId || '').trim();
    if (!normalized) return null;
    const lookup = isValidObjectId(normalized)
      ? { $or: [{ _id: normalized }, { id: normalized }] }
      : { id: normalized };
    return this.agentModel.findOne(lookup).exec();
  }

  private resolveModel(
    agent: AgentDocument,
    override?: { providerId: string; modelId: string },
  ): { providerId: string; modelId: string } {
    if (override?.providerId && override?.modelId) {
      return { providerId: override.providerId, modelId: override.modelId };
    }
    return {
      providerId: String(agent.model?.providerId || agent.model?.provider || ''),
      modelId: String(agent.model?.id || agent.model?.model || ''),
    };
  }
}
