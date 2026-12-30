import { Injectable, NotFoundException, Logger, BadRequestException, ForbiddenException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, isValidObjectId } from 'mongoose';
import { Agent, AgentDocument } from '@agent/schemas/agent.schema';
import { Skill, SkillDocument } from '../../schemas/agent-skill.schema';
import { Task, AIModel } from '../../../../../src/shared/types';
import { MemoEventBusService } from '../memos/memo-event-bus.service';
import { AgentRoleService } from './agent-role.service';
import { AgentExecutorService } from './agent-executor.service';
import { SeatClaimService } from '../connectors/seat-claim/seat-claim.service';
import {
  normalizeToolIds,
  normalizeToolId,
  uniqueStrings,
} from './agent.constants';
import { AgentTier, getTierByAgentRoleCode, normalizeAgentTier } from '../../../../../src/shared/agent-tier';
import { normalizePosition } from '../../../../../src/shared/position';

/** 专属助理角色 code（D-035）：仅用于助理模版等专属助理校验，不再影响内置 skill 绑定。 */
const ASSISTANT_ROLE_CODE = 'human-exclusive-assistant';

/** 系统管理员角色（REQ-0279）：可编辑 claimable / 可代他人分配。 */
const ADMIN_ROLES = new Set(['founder', 'co_founder', 'ceo', 'cto']);

export interface AgentActorContext {
  employeeId?: string;
  role?: string;
}

function isAdminRole(role?: string): boolean {
  return ADMIN_ROLES.has(String(role || '').trim());
}

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Re-export shared types for backward compatibility
export {
  AgentContext,
  ExecuteTaskResult,
  AgentMcpToolSummary,
  AgentMcpProfile,
  AgentBusinessRole,
  AgentToolPermissionSet,
  AgentMcpMapProfile,
} from './agent.types';

@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);

  constructor(
    @InjectModel(Agent.name) private agentModel: Model<AgentDocument>,
    @InjectModel(Skill.name) private skillModel: Model<SkillDocument>,
    private readonly memoEventBus: MemoEventBusService,
    private readonly agentRoleService: AgentRoleService,
    private readonly agentExecutorService: AgentExecutorService,
    private readonly seatClaimService: SeatClaimService,
  ) {}

  // ---- CRUD ----

  async createAgent(
    agentData: Omit<Agent, 'id' | 'createdAt' | 'updatedAt'>,
    actor?: AgentActorContext,
  ): Promise<Agent> {
    if (!agentData.name?.trim()) {
      throw new BadRequestException('Agent name is required');
    }
    if (!agentData.roleId?.trim()) {
      throw new BadRequestException('roleId is required');
    }
    if (!agentData.model?.id || !agentData.model?.name || !agentData.model?.provider || !agentData.model?.model) {
      throw new BadRequestException('Valid model configuration is required');
    }

    const role = await this.agentRoleService.assertRoleExists(agentData.roleId);
    const tier = this.resolveAgentTierOrThrow(agentData.tier, role?.code, role?.tier);

    const defaultSystemPrompt = this.buildDefaultIdentitySystemPrompt(role);

    const normalizedPromptTemplateRef = this.normalizePromptTemplateRef((agentData as any).promptTemplateRef);
    const { promptTemplateRef: _ignoredPromptTemplateRef, ...agentDataWithoutPromptTemplateRef } = agentData as any;

    const normalizedSkills = this.normalizeSkillIds(agentData.skills || []);
    const normalizedDefaultActive = this.normalizeDefaultActiveSkillIds(
      agentData.defaultActiveSkillIds || [],
      normalizedSkills,
    );

    const normalizedData: Omit<Agent, 'id' | 'createdAt' | 'updatedAt'> = {
      ...agentDataWithoutPromptTemplateRef,
      roleId: agentData.roleId.trim(),
      tier,
      systemPrompt: agentData.systemPrompt?.trim() || defaultSystemPrompt,
      model: {
        ...agentData.model,
        maxTokens: agentData.model.maxTokens || 4096,
        temperature: agentData.model.temperature ?? 0.7,
      },
      capabilities: agentData.capabilities || [],
      config: this.normalizeAgentConfig(agentData.config),
      tools: agentData.tools || [],
      skills: normalizedSkills,
      defaultActiveSkillIds: normalizedDefaultActive,
      personality: agentData.personality || {
        workEthic: 80,
        creativity: 75,
        leadership: 70,
        teamwork: 80,
      },
      learningAbility: agentData.learningAbility ?? 80,
      isActive: agentData.isActive ?? true,
    };

    // REQ-0279：createdBy 仅信任服务端鉴权上下文；claimable 仅管理员可写（非管理员强制默认 true）。
    const actorEmployeeId = String(actor?.employeeId || '').trim();
    const actorIsAdmin = isAdminRole(actor?.role);
    if (actorEmployeeId) {
      normalizedData.createdBy = actorEmployeeId;
    } else {
      delete normalizedData.createdBy;
    }
    if (actor?.role !== undefined) {
      if (actorIsAdmin && agentData.claimable !== undefined) {
        normalizedData.claimable = agentData.claimable !== false;
      } else if (!actorIsAdmin) {
        normalizedData.claimable = true;
      }
    }
    normalizedData.claimable = normalizedData.claimable !== false;

    // REQ-0165：projectRole 归一（设项目才有角色；全局 bot 不存角色）。
    const rawProjectId = typeof normalizedData.projectId === 'string' ? normalizedData.projectId.trim() : '';
    if (rawProjectId) {
      normalizedData.projectId = rawProjectId;
      normalizedData.projectRole = normalizedData.projectRole === 'manager' ? 'manager' : 'member';
    } else {
      delete normalizedData.projectId;
      delete normalizedData.projectRole;
    }

    if (normalizedPromptTemplateRef) {
      normalizedData.promptTemplateRef = normalizedPromptTemplateRef;
    }

    // [禁用] 基于角色的工具授权：工具直接分配给 bot，不再经过角色白名单校验。
    // normalizedData.tools = await this.agentRoleService.ensureToolsWithinRolePermissionWhitelist(
    //   normalizedData.roleId,
    //   normalizedData.tools || [],
    //   'create',
    // );
    // 全员内置 skill（builtinForAllBots=true）：创建 bot 时自动绑定并默认激活，含专属助理。
    // 该属性由 Skill 维护（界面勾选 / seed frontmatter），未同步任何内置 skill 时优雅跳过。
    const builtinSkillIds = await this.findBuiltinSkillIds();
    if (builtinSkillIds.length) {
      const mergedSkills = this.normalizeSkillIds([...(normalizedData.skills || []), ...builtinSkillIds]);
      normalizedData.skills = mergedSkills;
      normalizedData.defaultActiveSkillIds = this.normalizeDefaultActiveSkillIds(
        [...(normalizedData.defaultActiveSkillIds || []), ...builtinSkillIds],
        mergedSkills,
      );
    }
    await this.ensureSkillsExist(normalizedData.skills || []);
    // bot 工号：稳定配置键，创建时按系统递增分配（与可变 name 解耦）。
    if (!normalizedData.no?.trim()) {
      normalizedData.no = await this.allocateNo();
    }
    try {
      const modelConfig: AIModel = {
        id: normalizedData.model.id,
        name: normalizedData.model.name,
        provider: normalizedData.model.provider as AIModel['provider'],
        model: normalizedData.model.model,
        maxTokens: normalizedData.model.maxTokens || 4096,
        temperature: normalizedData.model.temperature ?? 0.7,
        topP: normalizedData.model.topP,
        reasoning: normalizedData.model.reasoning,
      };
      this.logger.log(`Agent ${normalizedData.name} using model: ${modelConfig.name} (${modelConfig.id})`);

      const newAgent = new this.agentModel(normalizedData);
      const created = await newAgent.save();
      // REQ-0279：非管理员创建的 bot 默认由创建者认领（boundBy=creator，不可 release）。
      if (actorEmployeeId && !actorIsAdmin) {
        await this.seatClaimService.claim(created.id, actorEmployeeId, { boundBy: 'creator' });
      }
      return created;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to create agent';
      this.logger.error(`Create agent failed: ${message}`);
      throw new BadRequestException(message);
    }
  }

  async getAgent(agentId: string): Promise<Agent | null> {
    return this.agentModel.findOne(this.buildAgentLookupQuery(agentId)).exec();
  }

  async getAgentByName(name: string): Promise<Agent | null> {
    return this.agentModel.findOne({ name }).exec();
  }

  async getAllAgents(filters?: { projectId?: string; agentIds?: string[] }): Promise<Agent[]> {
    const query: Record<string, any> = {};
    if (filters?.agentIds?.length) {
      query.id = { $in: filters.agentIds };
    } else if (filters?.projectId !== undefined) {
      query.projectId = filters.projectId || { $in: [null, '', undefined] };
    }
    return this.agentModel.find(query).exec();
  }

  async getAllAgentsPaginated(
    filters?: { projectId?: string; agentIds?: string[]; keyword?: string; tier?: string },
    options?: { page?: number; pageSize?: number; sort?: string },
  ): Promise<{ items: Agent[]; total: number; page: number; pageSize: number; totalPages: number }> {
    const page = Math.max(1, Number(options?.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(options?.pageSize) || 20));

    const query: Record<string, any> = {};
    if (filters?.agentIds?.length) {
      query.id = { $in: filters.agentIds };
    } else if (filters?.projectId !== undefined) {
      query.projectId = filters.projectId || { $in: [null, '', undefined] };
    }

    const keyword = String(filters?.keyword || '').trim();
    if (keyword) {
      const regex = new RegExp(escapeRegExp(keyword), 'i');
      query.$or = [{ name: regex }, { capabilities: regex }];
    }

    if (filters?.tier && filters.tier !== 'all') {
      query.tier = filters.tier;
    }

    let findQuery = this.agentModel.find(query);
    if (options?.sort === 'name') {
      findQuery = findQuery.sort({ name: 1 });
    } else if (options?.sort === 'createdAt') {
      findQuery = findQuery.sort({ createdAt: -1 });
    }

    const [items, total] = await Promise.all([
      findQuery.skip((page - 1) * pageSize).limit(pageSize).exec(),
      this.agentModel.countDocuments(query).exec(),
    ]);

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async getActiveAgents(filters?: { projectId?: string; agentIds?: string[] }): Promise<Agent[]> {
    const query: Record<string, any> = { isActive: true };
    if (filters?.agentIds?.length) {
      query.id = { $in: filters.agentIds };
    } else if (filters?.projectId !== undefined) {
      query.projectId = filters.projectId || { $in: [null, '', undefined] };
    }
    return this.agentModel.find(query).exec();
  }

  /** 将专属助理角色 Bot 设为助理模版（全局或岗位；全局仅 1，每岗位至多 1）。 */
  async setAssistantTemplate(
    agentId: string,
    input: { scope: 'global' | 'position'; position?: string },
  ): Promise<Agent> {
    const agent = await this.agentModel.findOne(this.buildAgentLookupQuery(agentId)).exec();
    if (!agent) {
      throw new NotFoundException(`Agent not found: ${agentId}`);
    }

    const role = await this.agentRoleService.getRoleById(String(agent.roleId || '').trim());
    if (role?.code !== ASSISTANT_ROLE_CODE) {
      throw new BadRequestException('Only exclusive assistant agents can be set as assistant template');
    }

    const scope = input?.scope;
    if (scope !== 'global' && scope !== 'position') {
      throw new BadRequestException('Invalid assistant template scope');
    }

    if (scope === 'global') {
      const conflict = await this.agentModel
        .findOne({ _id: { $ne: agent._id }, assistantTemplateScope: 'global' })
        .exec();
      if (conflict) {
        throw new BadRequestException('Global assistant template already exists');
      }
      agent.assistantTemplateScope = 'global';
      agent.assistantTemplatePosition = undefined;
    } else {
      const normalizedPosition = normalizePosition(input?.position);
      if (!normalizedPosition) {
        throw new BadRequestException('Invalid position');
      }
      const conflict = await this.agentModel
        .findOne({
          _id: { $ne: agent._id },
          assistantTemplatePosition: normalizedPosition,
        })
        .exec();
      if (conflict) {
        throw new BadRequestException(`Position ${normalizedPosition} already has an assistant template`);
      }
      agent.assistantTemplateScope = 'position';
      agent.assistantTemplatePosition = normalizedPosition;
      agent.position = normalizedPosition;
    }

    agent.updatedAt = new Date();
    await agent.save();
    this.logger.log(
      `Set assistant template for agent ${agentId}: ${scope}${scope === 'position' ? ` ${agent.assistantTemplatePosition}` : ''}`,
    );
    return agent;
  }

  /** 取消某 Bot 的助理模版身份（同时清除全局/岗位两种模版标记）。 */
  async clearAssistantTemplate(agentId: string): Promise<Agent | null> {
    const agent = await this.agentModel.findOne(this.buildAgentLookupQuery(agentId)).exec();
    if (!agent) {
      throw new NotFoundException(`Agent not found: ${agentId}`);
    }
    agent.assistantTemplateScope = undefined;
    agent.assistantTemplatePosition = undefined;
    agent.updatedAt = new Date();
    await agent.save();
    this.logger.log(`Cleared assistant template for agent ${agentId}`);
    return agent;
  }

  /** 查询已占用的助理模版（全局 + 各岗位），供前端禁用选项。 */
  async listAssistantTemplates(): Promise<{
    global: { agentId: string; name: string } | null;
    positions: Array<{ position: string; agentId: string; name: string }>;
  }> {
    const agents = await this.agentModel
      .find({
        $or: [
          { assistantTemplateScope: 'global' },
          { assistantTemplatePosition: { $type: 'string' } },
        ],
      })
      .exec();

    const globalAgent = agents.find((a) => a.assistantTemplateScope === 'global');
    const positionAgents = agents.filter(
      (a) => typeof a.assistantTemplatePosition === 'string' && a.assistantTemplatePosition,
    );

    const agentId = (a: AgentDocument): string => String(a.id || a._id || '').trim();
    const agentName = (a: AgentDocument): string => String(a.name || '').trim();

    return {
      global: globalAgent
        ? { agentId: agentId(globalAgent), name: agentName(globalAgent) }
        : null,
      positions: positionAgents.map((a) => ({
        position: String(a.assistantTemplatePosition),
        agentId: agentId(a),
        name: agentName(a),
      })),
    };
  }

  async updateAgent(
    agentId: string,
    updates: Partial<Agent>,
    actor?: AgentActorContext,
  ): Promise<Agent | null> {
    const existingAgent = await this.getAgent(agentId);
    if (!existingAgent) {
      throw new NotFoundException(`Agent not found: ${agentId}`);
    }

    const normalizedUpdates: any = {
      ...updates,
      updatedAt: new Date(),
    };

    // REQ-0279：claimable 仅管理员可写，非管理员提交拒绝。
    const hasClaimableField = Object.prototype.hasOwnProperty.call(updates, 'claimable');
    if (hasClaimableField) {
      if (!isAdminRole(actor?.role)) {
        throw new ForbiddenException('Only system admin can change claimable');
      }
      normalizedUpdates.claimable = updates.claimable !== false;
    }

    const hasConfigField = Object.prototype.hasOwnProperty.call(updates, 'config');
    if (hasConfigField) {
      normalizedUpdates.config = this.normalizeAgentConfig(updates.config);
    }

    const hasRoleIdField = Object.prototype.hasOwnProperty.call(updates, 'roleId');
    if (hasRoleIdField) {
      const normalizedRoleId = typeof updates.roleId === 'string' ? updates.roleId.trim() : '';
      if (!normalizedRoleId) {
        throw new BadRequestException('roleId is required');
      }
      normalizedUpdates.roleId = normalizedRoleId;
    } else if (!(existingAgent.roleId || '').trim()) {
      throw new BadRequestException('roleId is required');
    }

    const targetRoleId = hasRoleIdField ? normalizedUpdates.roleId : String(existingAgent.roleId || '').trim();
    const hasTierField = Object.prototype.hasOwnProperty.call(updates, 'tier');

    const targetRole = hasRoleIdField
      ? await this.agentRoleService.assertRoleExists(targetRoleId)
      : await this.agentRoleService.getRoleById(targetRoleId);

    if (!targetRole) {
      throw new BadRequestException(`Invalid roleId: ${targetRoleId}`);
    }

    if (hasRoleIdField || hasTierField) {
      const shouldBypassRoleTierConstraint = hasTierField && !hasRoleIdField;
      normalizedUpdates.tier = this.resolveAgentTierOrThrow(
        hasTierField ? updates.tier : existingAgent.tier,
        targetRole.code,
        targetRole.tier,
        true,
        !shouldBypassRoleTierConstraint,
      );
    }

    // [禁用] 基于角色的工具授权：工具直接分配给 bot，不再经过角色白名单校验。
    // const hasToolsField = Object.prototype.hasOwnProperty.call(updates, 'tools');
    // if (hasToolsField || hasRoleIdField) {
    //   const candidateTools = hasToolsField
    //     ? Array.isArray(updates.tools)
    //       ? updates.tools
    //       : []
    //     : Array.isArray(existingAgent.tools)
    //       ? existingAgent.tools
    //       : [];
    //   normalizedUpdates.tools = await this.agentRoleService.ensureToolsWithinRolePermissionWhitelist(
    //     targetRoleId,
    //     candidateTools,
    //     'update',
    //   );
    // }

    const hasApiKeyIdField = Object.prototype.hasOwnProperty.call(updates, 'apiKeyId');
    if (hasApiKeyIdField) {
      const normalizedApiKeyId = typeof updates.apiKeyId === 'string' ? updates.apiKeyId.trim() : '';

      if (normalizedApiKeyId) {
        normalizedUpdates.apiKeyId = normalizedApiKeyId;
      } else {
        delete normalizedUpdates.apiKeyId;
        normalizedUpdates.$unset = {
          ...(normalizedUpdates.$unset || {}),
          apiKeyId: 1,
        };
      }
    }

    const hasPromptTemplateRefField = Object.prototype.hasOwnProperty.call(updates, 'promptTemplateRef');
    if (hasPromptTemplateRefField) {
      const normalizedPromptTemplateRef = this.normalizePromptTemplateRef((updates as any).promptTemplateRef);
      if (normalizedPromptTemplateRef) {
        normalizedUpdates.promptTemplateRef = normalizedPromptTemplateRef;
      } else {
        delete normalizedUpdates.promptTemplateRef;
        normalizedUpdates.$unset = {
          ...(normalizedUpdates.$unset || {}),
          promptTemplateRef: 1,
        };
      }
    }

    // REQ-0165：projectId 独占（设项目后不可再分配给其他项目，除非显式解绑）+ projectRole 归一。
    const hasProjectIdField = Object.prototype.hasOwnProperty.call(updates, 'projectId');
    const hasProjectRoleField = Object.prototype.hasOwnProperty.call(updates, 'projectRole');
    if (hasProjectIdField) {
      const nextProjectId = typeof updates.projectId === 'string' ? updates.projectId.trim() : '';
      const currentProjectId = typeof existingAgent.projectId === 'string' ? existingAgent.projectId.trim() : '';
      if (nextProjectId && currentProjectId && nextProjectId !== currentProjectId) {
        throw new BadRequestException(
          `Agent is already bound to project '${currentProjectId}'; unbind it before assigning to another project`,
        );
      }
      if (nextProjectId) {
        normalizedUpdates.projectId = nextProjectId;
        if (!hasProjectRoleField && existingAgent.projectRole !== 'manager' && existingAgent.projectRole !== 'member') {
          normalizedUpdates.projectRole = 'member';
        }
      } else {
        // 显式解绑：清空 projectId 与 projectRole。
        delete normalizedUpdates.projectId;
        normalizedUpdates.$unset = {
          ...(normalizedUpdates.$unset || {}),
          projectId: 1,
          projectRole: 1,
        };
      }
    }
    if (hasProjectRoleField) {
      const role = (updates as any).projectRole;
      if (role === undefined || role === null || role === '') {
        delete normalizedUpdates.projectRole;
        normalizedUpdates.$unset = {
          ...(normalizedUpdates.$unset || {}),
          projectRole: 1,
        };
      } else if (role === 'manager' || role === 'member') {
        normalizedUpdates.projectRole = role;
      } else {
        throw new BadRequestException(`Invalid projectRole: ${role}`);
      }
    }

    const hasSkillsField = Object.prototype.hasOwnProperty.call(updates, 'skills');
    if (hasSkillsField) {
      const normalizedSkills = this.normalizeSkillIds(Array.isArray(updates.skills) ? updates.skills : []);
      await this.ensureSkillsExist(normalizedSkills);
      normalizedUpdates.skills = normalizedSkills;
    }

    const hasDefaultActiveField = Object.prototype.hasOwnProperty.call(updates, 'defaultActiveSkillIds');
    if (hasDefaultActiveField) {
      const boundSkills = hasSkillsField
        ? normalizedUpdates.skills
        : Array.isArray(existingAgent.skills) ? existingAgent.skills : [];
      normalizedUpdates.defaultActiveSkillIds = this.normalizeDefaultActiveSkillIds(
        Array.isArray(updates.defaultActiveSkillIds) ? updates.defaultActiveSkillIds : [],
        boundSkills,
      );
    }

    const updated = await this.agentModel.findByIdAndUpdate(
      (existingAgent as any)._id,
      normalizedUpdates,
      { new: true },
    ).exec();
    if (updated) {
      const runtimeAgentId = updated.id || (updated as any)._id?.toString?.() || agentId;
      this.memoEventBus.emit({
        name: 'agent.updated',
        agentId: runtimeAgentId,
        memoKinds: ['identity'],
      });
    }
    return updated;
  }

  async deleteAgent(agentId: string): Promise<boolean> {
    const existingAgent = await this.getAgent(agentId);
    if (!existingAgent) {
      return false;
    }
    // REQ-0199：内置 seed Bot（base team 4 个平台默认 Bot）不可删除。
    if ((existingAgent as any).seed === true) {
      throw new BadRequestException('内置 Bot 不可删除');
    }
    const result = await this.agentModel.deleteOne({ _id: (existingAgent as any)._id }).exec();
    return Boolean(result.deletedCount && result.deletedCount > 0);
  }

  async getAgentCapabilities(agentId: string): Promise<string[]> {
    const agent = await this.getAgent(agentId);
    return agent?.capabilities || [];
  }

  async isAgentAvailable(agentId: string): Promise<boolean> {
    const agent = await this.getAgent(agentId);
    return agent?.isActive || false;
  }

  // ---- migration ----

  async migrateAllToolIdsToCanonical(): Promise<{
    agentsScanned: number;
    agentsUpdated: number;
  }> {
    const agents = await this.agentModel.find().select({ _id: 1, tools: 1 }).lean().exec();
    let agentsUpdated = 0;
    for (const agent of agents as any[]) {
      const originalTools = Array.isArray(agent.tools) ? agent.tools : [];
      const normalized = normalizeToolIds(originalTools);
      if (JSON.stringify(originalTools) === JSON.stringify(normalized)) {
        continue;
      }
      await this.agentModel.updateOne({ _id: agent._id }, { $set: { tools: normalized } }).exec();
      agentsUpdated += 1;
    }

    return {
      agentsScanned: agents.length,
      agentsUpdated,
    };
  }

  // ---- facade: delegate to AgentTaskExecutorService ----

  async executeTask(agentId: string, task: Task, context?: any): Promise<string> {
    const agent = await this.getAgent(agentId);
    if (!agent) {
      throw new NotFoundException(`Agent not found: ${agentId}`);
    }
    return this.agentExecutorService.executeTask(agent, agentId, task, context);
  }

  async executeTaskDetailed(agentId: string, task: Task, context?: any): Promise<import('./agent.types').ExecuteTaskResult> {
    const agent = await this.getAgent(agentId);
    if (!agent) {
      throw new NotFoundException(`Agent not found: ${agentId}`);
    }
    return this.agentExecutorService.executeTaskDetailed(agent, agentId, task, context);
  }

  async executeTaskWithStreaming(
    agentId: string,
    task: Task,
    onToken: (token: string) => void,
    context?: any,
  ): Promise<import('./agent.types').ExecuteTaskResult> {
    const agent = await this.getAgent(agentId);
    if (!agent) {
      throw new NotFoundException(`Agent not found: ${agentId}`);
    }
    return this.agentExecutorService.executeTaskWithStreaming(agent, agentId, task, onToken, context);
  }

  async testAgentConnection(
    agentId: string,
    options?: { model?: AIModel; apiKeyId?: string; providerId?: string },
  ) {
    const agent = await this.getAgent(agentId);
    if (!agent) {
      return {
        success: false,
        error: 'Agent not found',
        timestamp: new Date().toISOString(),
      };
    }
    return this.agentExecutorService.testAgentConnection(agent, options);
  }

  async cancelRuntimeRun(runId: string, reason?: string): Promise<void> {
    return this.agentExecutorService.cancelRuntimeRun(runId, reason);
  }

  async cancelOpenCodeSession(
    sessionId: string,
    runtime?: { endpoint?: string; authEnable?: boolean },
  ): Promise<boolean> {
    return this.agentExecutorService.cancelOpenCodeSession(sessionId, runtime);
  }

  // ---- facade: delegate to AgentRoleService ----

  async getAvailableRoles(options?: { status?: 'active' | 'inactive' }) {
    return this.agentRoleService.getAvailableRoles(options);
  }

  async getRoleById(roleId: string) {
    return this.agentRoleService.getRoleById(roleId);
  }

  async createRole(
    input: {
      code: string;
      name: string;
      description?: string;
      capabilities?: string[];
      tools?: string[];
      promptTemplate?: string;
      status?: 'active' | 'inactive';
      tier?: AgentTier;
    },
  ) {
    return this.agentRoleService.createRole(input);
  }

  async updateRole(
    roleId: string,
    updates: {
      code?: string;
      name?: string;
      description?: string;
      capabilities?: string[];
      tools?: string[];
      promptTemplate?: string;
      status?: 'active' | 'inactive';
      tier?: AgentTier;
    },
  ) {
    return this.agentRoleService.updateRole(roleId, updates);
  }

  async deleteRole(roleId: string) {
    return this.agentRoleService.deleteRole(roleId);
  }

  async getAgentsMcpMap() {
    return this.agentRoleService.getAgentsMcpMap();
  }

  async getMcpAgents(options?: { includeHidden?: boolean }) {
    const agents = await this.getAllAgents();
    return this.agentRoleService.getMcpAgents(agents, options);
  }

  async getMcpAgent(agentId: string, options?: { includeHidden?: boolean }) {
    const agent = await this.getAgent(agentId);
    if (!agent) {
      throw new NotFoundException(`Agent not found: ${agentId}`);
    }
    return this.agentRoleService.getMcpAgent(agent, options);
  }

  async getToolPermissionSets() {
    return this.agentRoleService.getToolPermissionSets();
  }

  async upsertToolPermissionSet(
    roleCode: string,
    updates: Partial<Pick<import('./agent.types').AgentMcpMapProfile, 'tools' | 'permissions' | 'capabilities' | 'exposed' | 'description'>>,
  ) {
    return this.agentRoleService.upsertToolPermissionSet(roleCode, updates);
  }

  // ---- facade: delegate to AgentRoleService (MCP profile compat) ----

  async getMcpProfiles() {
    return this.agentRoleService.getMcpProfiles();
  }

  async getMcpProfile(roleCode: string) {
    return this.agentRoleService.getMcpProfile(roleCode);
  }

  async upsertMcpProfile(roleCode: string, updates: Partial<import('./agent.types').AgentMcpMapProfile>) {
    return this.agentRoleService.upsertMcpProfile(roleCode, updates);
  }

  // ---- private helpers ----

  private buildAgentLookupQuery(agentIdentifier: string): Record<string, unknown> {
    const normalizedIdentifier = String(agentIdentifier || '').trim();
    if (!normalizedIdentifier) {
      return { id: '__missing_agent_identifier__' };
    }
    if (isValidObjectId(normalizedIdentifier)) {
      return {
        $or: [{ _id: normalizedIdentifier }, { id: normalizedIdentifier }],
      };
    }
    return { id: normalizedIdentifier };
  }

  private normalizeAgentConfig(config: unknown): Record<string, unknown> {
    if (config === undefined || config === null) {
      return {};
    }

    if (typeof config !== 'object' || Array.isArray(config)) {
      throw new BadRequestException('config must be a JSON object');
    }

    return { ...(config as Record<string, unknown>) };
  }

  private normalizePromptTemplateRef(input: unknown): { scene: string; role: string } | undefined {
    if (input === undefined || input === null) {
      return undefined;
    }
    if (typeof input !== 'object' || Array.isArray(input)) {
      throw new BadRequestException('promptTemplateRef must be an object with scene and role');
    }

    const scene = String((input as any).scene || '').trim();
    const role = String((input as any).role || '').trim();
    if (!scene || !role) {
      throw new BadRequestException('promptTemplateRef requires non-empty scene and role');
    }

    return { scene, role };
  }

  private normalizeSkillIds(skillIds: string[]): string[] {
    return uniqueStrings(skillIds || []);
  }

  /** 默认激活 skill 必须是绑定池（skills）的子集，越界项静默剔除。 */
  private normalizeDefaultActiveSkillIds(defaultActiveSkillIds: string[], boundSkillIds: string[]): string[] {
    const bound = new Set(this.normalizeSkillIds(boundSkillIds));
    return this.normalizeSkillIds(defaultActiveSkillIds).filter((skillId) => bound.has(skillId));
  }

  private resolveAgentTierOrThrow(
    requestedTier: unknown,
    roleCode?: string,
    roleTier?: unknown,
    allowTierCoercion = false,
    enforceRoleTierConstraint = true,
  ): AgentTier {
    const normalizedRequestedTier = normalizeAgentTier(requestedTier);
    if (requestedTier !== undefined && !normalizedRequestedTier) {
      throw new BadRequestException('tier must be one of core_kernel, manager, executor, intern');
    }

    const mappedTier = normalizeAgentTier(roleTier) || getTierByAgentRoleCode(roleCode);
    const resolvedTier = normalizedRequestedTier || mappedTier;

    if (enforceRoleTierConstraint && normalizedRequestedTier && normalizedRequestedTier !== mappedTier) {
      if (allowTierCoercion) {
        this.logger.warn(
          `coerce tier for role ${String(roleCode || '').trim() || 'unknown'}: requested ${normalizedRequestedTier}, applied ${mappedTier}`,
        );
        return mappedTier;
      }
      throw new BadRequestException(
        `tier mismatch for role ${String(roleCode || '').trim() || 'unknown'}: expected ${mappedTier}, got ${normalizedRequestedTier}`,
      );
    }

    return resolvedTier;
  }

  private async ensureSkillsExist(skillIds: string[]): Promise<void> {
    const normalizedSkillIds = this.normalizeSkillIds(skillIds);
    if (!normalizedSkillIds.length) return;

    const skills = await this.skillModel.find({ id: { $in: normalizedSkillIds } }).select({ id: 1 }).lean().exec();
    const existingIds = new Set((skills || []).map((item: any) => String(item.id || '').trim()).filter(Boolean));
    const missing = normalizedSkillIds.filter((skillId) => !existingIds.has(skillId));
    if (missing.length) {
      throw new BadRequestException(`Invalid skills: ${missing.join(', ')}`);
    }
  }

  /** 查全员内置 skill id（builtinForAllBots=true 且未 disabled），供创建 bot 时自动绑定。 */
  private async findBuiltinSkillIds(): Promise<string[]> {
    const skills = await this.skillModel
      .find({ builtinForAllBots: true, status: { $ne: 'disabled' } })
      .select({ id: 1 })
      .lean()
      .exec();
    return this.normalizeSkillIds(
      (skills || []).map((item: any) => String(item.id || '').trim()).filter(Boolean),
    );
  }

  /** 分配下一个 bot 工号：读当前最大 `no` 递增，`^[A-Z]\d{4}$`（B0001 起，超 B9999 进位下一字母）。 */
  private async allocateNo(): Promise<string> {
    const doc = await this.agentModel
      .findOne({ no: { $exists: true, $nin: [null, ''] } })
      .sort({ no: -1 })
      .select({ no: 1 })
      .lean()
      .exec();
    return nextBotNo((doc as { no?: string } | null)?.no);
  }

  private buildDefaultIdentitySystemPrompt(role?: { promptTemplate?: string } | null): string {
    // 默认身份 systemPrompt 以角色 promptTemplate 为主（与 team-seed-loader 的 systemPrompt 来源一致）。
    return String(role?.promptTemplate || '').trim();
  }
}

/** bot 工号格式：1 个大写字母 + 4 位数字（如 B0004）。 */
const BOT_NO_REGEX = /^[A-Z]\d{4}$/;

/** 计算下一个 bot 工号：`B0001` 起递增，超 `B9999` 进位下一字母。 */
export function nextBotNo(current: string | undefined | null): string {
  const last = current ? String(current).trim() : '';
  if (!BOT_NO_REGEX.test(last)) return 'B0001';
  const letterCode = last.charCodeAt(0);
  const digits = Number(last.slice(1));
  if (digits < 9999) {
    return `${String.fromCharCode(letterCode)}${String(digits + 1).padStart(4, '0')}`;
  }
  const nextLetter = String.fromCharCode(letterCode + 1);
  if (nextLetter > 'Z') {
    throw new Error('bot 工号已耗尽（超过 Z9999）');
  }
  return `${nextLetter}0001`;
}
