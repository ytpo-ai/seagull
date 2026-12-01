import { Injectable, Logger, ConflictException, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Employee, EmployeeDocument, EmployeeType, EmployeeStatus, EmployeeRole } from '../../shared/schemas/employee.schema';
import { EmployeeOnboarding, EmployeeOnboardingDocument, OnboardingStatus } from '../../shared/schemas/employee-onboarding.schema';
import { Position as PositionEntity, PositionDocument } from '../../shared/schemas/position.schema';
import { AgentClientService } from '../agents-client/agent-client.service';
import { InvitationService } from '../invitations/invitation.service';
import { v4 as uuidv4 } from 'uuid';
import { AVAILABLE_MODELS } from '../../config/models';
import type { AIModel, Agent } from '../../shared/types';
import { AgentRoleTier, normalizeAgentRoleTier } from '../../shared/role-tier';
import { Position, normalizePosition } from '../../shared/position';

export interface CreateEmployeeDto {
  type: EmployeeType;
  // 人类员工字段
  userId?: string;
  name?: string;
  email?: string;
  avatar?: string;
  // 共同字段
  role?: EmployeeRole;
  tier?: AgentRoleTier;
  departmentId?: string;
  positionId?: string;
  title?: string;
  description?: string;
  position?: Position;
  salary?: number;
  shares?: number;
  stockOptions?: number;
  capabilities?: string[];
  allowAIProxy?: boolean;
  aiProxyAgentId?: string;
  exclusiveAssistantAgentId?: string;
  /** 是否同步创建专属助理（默认 true；false 则跳过 onboarding 与助理创建）。 */
  syncAssistant?: boolean;
}

export interface UpdateEmployeeDto {
  name?: string;
  email?: string;
  avatar?: string;
  role?: EmployeeRole;
  tier?: AgentRoleTier;
  departmentId?: string;
  positionId?: string;
  title?: string;
  description?: string;
  position?: Position;
  status?: EmployeeStatus;
  salary?: number;
  shares?: number;
  stockOptions?: number;
  capabilities?: string[];
  permissions?: string[];
  toolAccess?: string[];
  allowAIProxy?: boolean;
  aiProxyAgentId?: string;
  exclusiveAssistantAgentId?: string;
  meetingPreferences?: Employee['meetingPreferences'];
}

export interface EmployeeStats {
  total: number;
  byType: Array<{ _id: string; count: number }>;
  byStatus: Array<{ _id: string; count: number }>;
  byDepartment: Array<{ _id: string; count: number }>;
  humans: number;
  agents: number;
}

@Injectable()
export class EmployeeService implements OnModuleInit {
  private readonly logger = new Logger(EmployeeService.name);

  constructor(
    @InjectModel(Employee.name) private employeeModel: Model<EmployeeDocument>,
    @InjectModel(EmployeeOnboarding.name) private onboardingModel: Model<EmployeeOnboardingDocument>,
    @InjectModel(PositionEntity.name) private positionModel: Model<PositionDocument>,
    private readonly agentClientService: AgentClientService,
    private readonly invitationService: InvitationService,
  ) {}

  async onModuleInit(): Promise<void> {
    const purgeResult = await this.employeeModel.deleteMany({ type: EmployeeType.AGENT }).exec();
    if (purgeResult.deletedCount) {
      this.logger.warn(`Purged legacy AI agent employees: ${purgeResult.deletedCount}`);
    }
  }

  private pickDefaultAssistantModel(): AIModel {
    const preferredIds = ['gpt-4o-mini', 'gpt-4o', 'claude-sonnet-4-6', 'gemini-1.5-flash'];
    for (const modelId of preferredIds) {
      const found = AVAILABLE_MODELS.find((model) => model.id === modelId);
      if (found) {
        return found;
      }
    }

    return AVAILABLE_MODELS[0];
  }

  private async buildAssistantName(baseName: string): Promise<string> {
    const allAgents = await this.agentClientService.getAllAgents();
    const taken = new Set(
      (allAgents || [])
        .map((agent) => String(agent.name || '').trim().toLowerCase())
        .filter(Boolean),
    );

    const normalizedBase = baseName.trim() || '专属助理';
    if (!taken.has(normalizedBase.toLowerCase())) {
      return normalizedBase;
    }

    for (let idx = 2; idx <= 999; idx += 1) {
      const candidate = `${normalizedBase} ${idx}`;
      if (!taken.has(candidate.toLowerCase())) {
        return candidate;
      }
    }

    return `${normalizedBase} ${Date.now()}`;
  }

  private buildAssistantDisplayName(ownerName: string): string {
    const normalized = ownerName.trim();
    if (!normalized) {
      return '专属助理';
    }
    return `${normalized} 的专属助理`;
  }

  /** 查找某岗位的助理模版 Bot（每岗位至多一个，取首个 active）。 */
  private async findAssistantTemplate(position: Position): Promise<Agent | null> {
    const agents = await this.agentClientService.getAllAgents();
    return (
      (agents || []).find(
        (agent) => agent.assistantTemplatePosition === position && agent.isActive !== false,
      ) || null
    );
  }

  /** 查找全局助理模版 Bot（全局至多一个，取首个 active）。 */
  private async findGlobalAssistantTemplate(): Promise<Agent | null> {
    const agents = await this.agentClientService.getAllAgents();
    return (
      (agents || []).find(
        (agent) => agent.assistantTemplateScope === 'global' && agent.isActive !== false,
      ) || null
    );
  }

  /** 从员工的 position / positionId 解析出岗位 code（兼容岗位 DB 实体）。 */
  private async resolveEmployeePosition(employee: Employee): Promise<Position | undefined> {
    let position = normalizePosition(employee.position);
    if (employee.positionId) {
      const positionDoc = await this.positionModel.findOne({ id: employee.positionId }).lean().exec();
      position = positionDoc ? normalizePosition(positionDoc.code) : position;
    }
    return position;
  }

  /** 从 positionId 解析出岗位 code。 */
  private async resolvePositionByPositionId(positionId?: string): Promise<Position | undefined> {
    if (!positionId) {
      return undefined;
    }
    const positionDoc = await this.positionModel.findOne({ id: positionId }).lean().exec();
    return positionDoc ? normalizePosition(positionDoc.code) : undefined;
  }

  private async attachAssistantNames(employees: EmployeeDocument[]): Promise<Array<Employee & { exclusiveAssistantName?: string; passwordSet: boolean }>> {
    const assistantIds = Array.from(
      new Set(
        employees
          .map((employee) => employee.exclusiveAssistantAgentId || employee.aiProxyAgentId)
          .filter((id): id is string => !!id),
      ),
    );

    if (assistantIds.length === 0) {
      return employees.map((employee) => ({
        ...employee.toObject(),
        passwordSet: !!employee.passwordHash,
      }));
    }

    const nameById = new Map<string, string>();
    try {
      const allAgents = await this.agentClientService.getAllAgents();
      for (const agent of allAgents || []) {
        const id = String((agent as Agent).id || '').trim();
        if (!id) {
          continue;
        }
        nameById.set(id, String(agent.name || '').trim());
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.warn(`Failed to resolve assistant names from agents service: ${message}`);
    }

    return employees.map((employee) => {
      const assistantId = employee.exclusiveAssistantAgentId || employee.aiProxyAgentId;
      const assistantName = assistantId ? nameById.get(assistantId) : undefined;
      return {
        ...employee.toObject(),
        exclusiveAssistantName: assistantName || undefined,
        passwordSet: !!employee.passwordHash,
      };
    });
  }

  /**
   * 创建员工（人类或Agent）
   */
  async createEmployee(dto: CreateEmployeeDto): Promise<Employee> {
    if (dto.type !== EmployeeType.HUMAN) {
      throw new ConflictException('AI Agent employee identity has been removed; only human employees are supported');
    }

    // 验证必填字段
    if (!dto.name) {
      throw new ConflictException('Human employee must have a name');
    }

    // 检查是否已存在
    if (dto.userId) {
      const existing = await this.employeeModel.findOne({
        userId: dto.userId,
      }).exec();
      if (existing) {
        throw new ConflictException('User is already an employee');
      }
    }

    if (dto.exclusiveAssistantAgentId) {
      const assistantAgent = await this.agentClientService.getAgent(dto.exclusiveAssistantAgentId);
      if (!assistantAgent) {
        throw new ConflictException('Exclusive assistant agent does not exist or is unavailable');
      }

      const duplicateAssistant = await this.employeeModel.findOne({
        type: EmployeeType.HUMAN,
        $or: [
          { exclusiveAssistantAgentId: dto.exclusiveAssistantAgentId },
          { aiProxyAgentId: dto.exclusiveAssistantAgentId },
        ],
      }).exec();
      if (duplicateAssistant) {
        throw new ConflictException('This agent is already bound as another human account assistant');
      }
    }

    const tier = normalizeAgentRoleTier(dto.tier) || 'employee';

    const employee = new this.employeeModel({
      id: uuidv4(),
      type: dto.type,
      userId: dto.userId,
      name: dto.name,
      email: dto.email ? dto.email.toLowerCase() : undefined,
      avatar: dto.avatar,
      tier,
      departmentId: dto.departmentId,
      positionId: dto.positionId,
      description: dto.description,
      joinDate: new Date(),
      status: EmployeeStatus.ACTIVE,
      salary: dto.salary || 0,
      shares: dto.shares || 0,
      stockOptions: dto.stockOptions || 0,
      capabilities: dto.capabilities || [],
      allowAIProxy: dto.allowAIProxy || false,
      aiProxyAgentId: dto.aiProxyAgentId,
      exclusiveAssistantAgentId: dto.exclusiveAssistantAgentId || dto.aiProxyAgentId,
      meetingPreferences: {
        autoJoin: true,
        notifications: true,
        preferredMeetingTypes: [],
      },
      performance: {
        overallScore: 0,
        taskCompletionRate: 0,
        codeQuality: 0,
        collaboration: 0,
        innovation: 0,
        efficiency: 0,
        totalEvaluations: 0,
      },
      statistics: {
        totalTasks: 0,
        completedTasks: 0,
        totalTokens: 0,
        totalCost: 0,
        meetingsAttended: 0,
        meetingsHosted: 0,
      },
    });

    const saved = await employee.save();
    this.logger.log(`Created ${dto.type} employee: ${saved.name || saved.id}`);

    // 创建员工后自动生成一条邀请记录（best-effort，不阻断开户）。
    await this.createInvitationForEmployee(saved).catch((error) => {
      this.logger.warn(`Auto-create invitation failed for ${saved.id}: ${error instanceof Error ? error.message : 'unknown error'}`);
    });

    // REQ-0196: 加账号即分配专属助理（isActive=false）+ 落 onboarding(pending)，best-effort 不阻断开户。
    // syncAssistant=false 时跳过（后续可手动「生成助理」）。
    if (dto.syncAssistant !== false) {
      await this.provisionOnboarding(saved.id).catch((error) => {
        this.logger.warn(`Onboarding provisioning failed for ${saved.id}: ${error instanceof Error ? error.message : 'unknown error'}`);
      });
    }

    return saved;
  }

  /** 为员工自动生成一条待处理邀请记录。 */
  private async createInvitationForEmployee(employee: Employee): Promise<void> {
    if (!employee.email) {
      return;
    }
    await this.invitationService.createInvitation({
      invitedBy: employee.id,
      invitedByName: '系统',
      name: employee.name,
      email: employee.email,
      tier: normalizeAgentRoleTier(employee.tier) || 'employee',
      departmentId: employee.departmentId,
      positionId: employee.positionId,
      employeeId: employee.id,
    });
  }

  /**
   * 获取组织下的所有员工
   */
  async getEmployeesByOrganization(
    filters?: { type?: EmployeeType; status?: EmployeeStatus; departmentId?: string }
  ): Promise<Array<Employee & { exclusiveAssistantName?: string; passwordSet: boolean }>> {
    if (filters?.type && filters.type !== EmployeeType.HUMAN) {
      return [];
    }

    const query: any = { type: EmployeeType.HUMAN };
    if (filters?.status) query.status = filters.status;
    if (filters?.departmentId) query.departmentId = filters.departmentId;

    const employees = await this.employeeModel.find(query).sort({ createdAt: -1 }).exec();
    return this.attachAssistantNames(employees);
  }

  /**
   * 获取单个员工
   */
  async getEmployee(employeeId: string): Promise<Employee | null> {
    return this.employeeModel.findOne({ id: employeeId }).exec();
  }

  /**
   * 通过Agent ID获取员工
   */
  async getEmployeeByAgentId(agentId: string): Promise<Employee | null> {
    return this.employeeModel.findOne({ agentId }).exec();
  }

  /**
   * 通过用户ID获取员工
   */
  async getEmployeeByUserId(userId: string): Promise<Employee | null> {
    return this.employeeModel.findOne({ userId }).exec();
  }

  /**
   * 更新员工信息
   */
  async updateEmployee(employeeId: string, dto: UpdateEmployeeDto): Promise<Employee | null> {
    const existing = await this.employeeModel.findOne({ id: employeeId }).exec();
    if (!existing) {
      return null;
    }

    const normalizedUpdate: UpdateEmployeeDto = { ...dto };
    if (dto.tier !== undefined) {
      normalizedUpdate.tier = normalizeAgentRoleTier(dto.tier) || 'employee';
    }
    if (dto.email !== undefined) {
      normalizedUpdate.email = dto.email ? dto.email.toLowerCase() : undefined;
    }
    if (dto.position !== undefined) {
      normalizedUpdate.position = normalizePosition(dto.position);
    }
    if (dto.exclusiveAssistantAgentId !== undefined) {
      if (dto.exclusiveAssistantAgentId) {
        const assistantAgent = await this.agentClientService.getAgent(dto.exclusiveAssistantAgentId);
        if (!assistantAgent) {
          throw new ConflictException('Exclusive assistant agent does not exist or is unavailable');
        }

        const duplicateAssistant = await this.employeeModel.findOne({
          id: { $ne: employeeId },
          type: EmployeeType.HUMAN,
          $or: [
            { exclusiveAssistantAgentId: dto.exclusiveAssistantAgentId },
            { aiProxyAgentId: dto.exclusiveAssistantAgentId },
          ],
        }).exec();
        if (duplicateAssistant) {
          throw new ConflictException('This agent is already bound as another human account assistant');
        }
      }

      normalizedUpdate.aiProxyAgentId = dto.exclusiveAssistantAgentId || undefined;
      normalizedUpdate.allowAIProxy = !!dto.exclusiveAssistantAgentId;
    }

    const updated = await this.employeeModel.findOneAndUpdate(
      { id: employeeId },
      { ...normalizedUpdate, updatedAt: new Date() },
      { new: true }
    ).exec();

    const nextName = String(dto.name || '').trim();
    const prevName = String(existing.name || '').trim();
    const assistantAgentId = updated?.exclusiveAssistantAgentId || updated?.aiProxyAgentId;
    const shouldSyncAssistantName = !!updated && !!assistantAgentId && !!nextName && nextName !== prevName;
    if (shouldSyncAssistantName && assistantAgentId) {
      const targetAssistantName = this.buildAssistantDisplayName(nextName);
      await this.agentClientService.updateAgent(assistantAgentId, { name: targetAssistantName });
    }

    if (updated) {
      this.logger.log(`Updated employee: ${employeeId}`);
    }

    return updated;
  }

  /**
   * 删除员工
   */
  async deleteEmployee(employeeId: string): Promise<boolean> {
    const result = await this.employeeModel.findOneAndDelete({ id: employeeId }).exec();
    if (result) {
      this.logger.log(`Deleted employee: ${employeeId}`);
      return true;
    }
    return false;
  }

  /**
   * 转正员工（试用期结束）
   */
  async confirmEmployee(employeeId: string): Promise<Employee | null> {
    return this.employeeModel.findOneAndUpdate(
      { id: employeeId },
      { 
        status: EmployeeStatus.ACTIVE,
        probationEndDate: new Date(),
        updatedAt: new Date(),
      },
      { new: true }
    ).exec();
  }

  /**
   * 解雇员工
   */
  async terminateEmployee(employeeId: string, reason?: string): Promise<Employee | null> {
    return this.employeeModel.findOneAndUpdate(
      { id: employeeId },
      { 
        status: EmployeeStatus.TERMINATED,
        updatedAt: new Date(),
      },
      { new: true }
    ).exec();
  }

  /**
   * 获取员工统计
   */
  async getEmployeeStats(): Promise<EmployeeStats> {
    const total = await this.employeeModel.countDocuments({ type: EmployeeType.HUMAN });
    
    const byType = await this.employeeModel.aggregate([
      { $match: { type: EmployeeType.HUMAN } },
      { $group: { _id: '$type', count: { $sum: 1 } } },
    ]);

    const byStatus = await this.employeeModel.aggregate([
      { $match: { type: EmployeeType.HUMAN } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);

    const byDepartment = await this.employeeModel.aggregate([
      { $match: { type: EmployeeType.HUMAN } },
      { $group: { _id: '$departmentId', count: { $sum: 1 } } },
    ]);

    const humans = byType.find(t => t._id === EmployeeType.HUMAN)?.count || 0;
    const agents = 0;

    return {
      total,
      byType,
      byStatus,
      byDepartment,
      humans,
      agents,
    };
  }

  /**
   * 设置AI代理（人类员工可以设置AI代理参加会议）
   */
  async setAIProxy(employeeId: string, agentId: string | null): Promise<Employee | null> {
    const employee = await this.employeeModel.findOne({ id: employeeId }).exec();
    if (!employee) return null;

    if (employee.type !== EmployeeType.HUMAN) {
      throw new ConflictException('Only human employees can set AI proxy');
    }

    if (agentId) {
      const assistantAgent = await this.agentClientService.getAgent(agentId);
      if (!assistantAgent) {
        throw new ConflictException('Exclusive assistant agent does not exist or is unavailable');
      }

      const duplicateAssistant = await this.employeeModel.findOne({
        id: { $ne: employeeId },
        type: EmployeeType.HUMAN,
        $or: [
          { exclusiveAssistantAgentId: agentId },
          { aiProxyAgentId: agentId },
        ],
      }).exec();
      if (duplicateAssistant) {
        throw new ConflictException('This agent is already bound as another human account assistant');
      }
    }

    employee.allowAIProxy = !!agentId;
    employee.aiProxyAgentId = agentId || undefined;
    employee.exclusiveAssistantAgentId = agentId || undefined;
    employee.updatedAt = new Date();

    await employee.save();
    this.logger.log(`Set AI proxy for employee ${employeeId}: ${agentId}`);

    return employee;
  }

  async setExclusiveAssistant(employeeId: string, agentId: string): Promise<Employee | null> {
    const employee = await this.employeeModel.findOne({ id: employeeId }).exec();
    if (!employee) return null;

    if (employee.type !== EmployeeType.HUMAN) {
      throw new ConflictException('Only human employees can bind exclusive assistant');
    }

    const agent = await this.agentClientService.getAgent(agentId);
    if (!agent) {
      throw new ConflictException('Exclusive assistant agent does not exist or is unavailable');
    }

    const conflictBinding = await this.employeeModel.findOne({
      id: { $ne: employeeId },
      type: EmployeeType.HUMAN,
      $or: [
        { exclusiveAssistantAgentId: agentId },
        { aiProxyAgentId: agentId },
      ],
    }).exec();
    if (conflictBinding) {
      throw new ConflictException('This agent is already bound as another human account assistant');
    }

    employee.exclusiveAssistantAgentId = agentId;
    employee.allowAIProxy = true;
    employee.aiProxyAgentId = agentId;
    employee.updatedAt = new Date();
    await employee.save();

    this.logger.log(`Set exclusive assistant for employee ${employeeId}: ${agentId}`);
    return employee;
  }

  async getExclusiveAssistant(employeeId: string): Promise<{ employeeId: string; agentId: string | null } | null> {
    const employee = await this.employeeModel.findOne({ id: employeeId }).exec();
    if (!employee) return null;

    return {
      employeeId,
      agentId: employee.exclusiveAssistantAgentId || employee.aiProxyAgentId || null,
    };
  }

  async createAndBindExclusiveAssistant(employeeId: string): Promise<Employee | null> {
    const employee = await this.employeeModel.findOne({ id: employeeId }).exec();
    if (!employee) return null;

    if (employee.type !== EmployeeType.HUMAN) {
      throw new ConflictException('Only human employees can create exclusive assistant');
    }

    const existingAssistantId = employee.exclusiveAssistantAgentId || employee.aiProxyAgentId;
    if (existingAssistantId) {
      const existingAssistant = await this.agentClientService.getAgent(existingAssistantId);
      if (existingAssistant) {
        employee.exclusiveAssistantAgentId = existingAssistantId;
        employee.aiProxyAgentId = existingAssistantId;
        employee.allowAIProxy = true;
        employee.updatedAt = new Date();
        await employee.save();
        return employee;
      }
    }

    const duplicateAssistant = await this.employeeModel.findOne({
      id: { $ne: employeeId },
      type: EmployeeType.HUMAN,
      $or: [
        { exclusiveAssistantAgentId: existingAssistantId },
        { aiProxyAgentId: existingAssistantId },
      ],
    }).exec();
    if (existingAssistantId && duplicateAssistant) {
      throw new ConflictException('This agent is already bound as another human account assistant');
    }

    const ownerDisplayName = employee.name || employee.email || employee.id;
    const assistantName = await this.buildAssistantName(this.buildAssistantDisplayName(ownerDisplayName));
    const assistantRoleId = process.env.DEFAULT_EXCLUSIVE_ASSISTANT_ROLE_ID || 'role-human-exclusive-assistant';

    // 按模版继承：岗位模版优先，其次全局模版，无则默认配置（REQ-0196）。
    const position = await this.resolveEmployeePosition(employee);
    const positionTemplate = position ? await this.findAssistantTemplate(position) : null;
    const templateAgent = positionTemplate || (await this.findGlobalAssistantTemplate());
    if (templateAgent) {
      const source = positionTemplate ? `position ${position}` : 'global';
      this.logger.log(`Found assistant template (${source}): ${templateAgent.id}`);
    }

    const model = templateAgent?.model || this.pickDefaultAssistantModel();
    const capabilities = templateAgent?.capabilities?.length
      ? templateAgent.capabilities
      : ['personal_schedule_management', 'task_followup', 'communication_drafting'];
    const systemPrompt = templateAgent?.systemPrompt?.trim()
      || `你是 ${ownerDisplayName} 的专属助理。你在会议中默认保持被动，仅在该人类明确 @ 你时响应。请保持简洁、专业，并优先执行个人事务协调与行动跟进。`;
    const tools = templateAgent?.tools?.length
      ? templateAgent.tools
      : [
          'builtin.data-gathering.web.search',
          'builtin.data-gathering.web.fetch',
          'builtin.data-gathering.content.extract',
        ];
    const permissions = templateAgent?.permissions || [];
    const personality = templateAgent?.personality || {
      workEthic: 90,
      creativity: 70,
      leadership: 55,
      teamwork: 92,
    };
    const learningAbility = templateAgent?.learningAbility ?? 85;
    const config = templateAgent?.config;
    // 模版技能继承：绑定的 skill 与默认激活 skill 一起继承（REQ-0196 增补）。
    const skills = templateAgent?.skills?.length ? templateAgent.skills : [];
    const defaultActiveSkillIds = templateAgent?.defaultActiveSkillIds?.length
      ? templateAgent.defaultActiveSkillIds
      : [];

    let createdAssistant: Agent;
    try {
      createdAssistant = await this.agentClientService.createAgent({
        name: assistantName,
        roleId: assistantRoleId,
        model,
        capabilities,
        systemPrompt,
        isActive: false, // REQ-0196：创建即禁用，接受邀请后启用
        tools,
        skills,
        defaultActiveSkillIds,
        permissions,
        personality,
        learningAbility,
        position,
        ...(config && Object.keys(config).length ? { config } : {}),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      this.logger.error(`Failed to auto-create exclusive assistant for employee ${employeeId}: ${message}`);
      throw new ConflictException('Failed to create exclusive assistant agent');
    }

    const newAssistantId = String(createdAssistant.id || '');
    if (!newAssistantId) {
      throw new ConflictException('Failed to create exclusive assistant agent');
    }

    const sharedAgentConflict = await this.employeeModel.findOne({
      id: { $ne: employeeId },
      type: EmployeeType.HUMAN,
      $or: [
        { exclusiveAssistantAgentId: newAssistantId },
        { aiProxyAgentId: newAssistantId },
      ],
    }).exec();
    if (sharedAgentConflict) {
      throw new ConflictException('Generated assistant is already bound to another human account, please retry');
    }

    employee.exclusiveAssistantAgentId = newAssistantId;
    employee.aiProxyAgentId = newAssistantId;
    employee.allowAIProxy = true;
    employee.updatedAt = new Date();
    await employee.save();

    this.logger.log(`Auto created and bound exclusive assistant for employee ${employeeId}: ${newAssistantId}`);
    return employee;
  }

  /** 解析某岗位创建专属助理时将使用的模版（岗位 → 全局 → 默认），供前端展示。 */
  async resolveAssistantTemplate(positionId?: string): Promise<{
    templateAgentId: string | null;
    templateAgentName: string | null;
    source: 'position' | 'global' | 'default';
  }> {
    const position = await this.resolvePositionByPositionId(positionId);
    const positionTemplate = position ? await this.findAssistantTemplate(position) : null;
    if (positionTemplate) {
      return {
        templateAgentId: String(positionTemplate.id || '').trim() || null,
        templateAgentName: positionTemplate.name || null,
        source: 'position',
      };
    }
    const globalTemplate = await this.findGlobalAssistantTemplate();
    if (globalTemplate) {
      return {
        templateAgentId: String(globalTemplate.id || '').trim() || null,
        templateAgentName: globalTemplate.name || null,
        source: 'global',
      };
    }
    return { templateAgentId: null, templateAgentName: null, source: 'default' };
  }

  /** 员工接受邀请后启用其专属助理（isActive=true）。 */
  async activateExclusiveAssistant(employeeId: string): Promise<void> {
    const employee = await this.employeeModel.findOne({ id: employeeId }).exec();
    const assistantId = employee?.exclusiveAssistantAgentId || employee?.aiProxyAgentId;
    if (!assistantId) {
      return;
    }
    await this.agentClientService.updateAgent(assistantId, { isActive: true });
  }

  /** 查询员工入职引导记录。 */
  async getOnboarding(employeeId: string): Promise<EmployeeOnboarding | null> {
    return this.onboardingModel.findOne({ employeeId }).lean().exec();
  }

  /** 入职引导进入 in-progress（加 connector key 后）。 */
  async markOnboardingInProgress(employeeId: string): Promise<EmployeeOnboarding | null> {
    return this.transitionOnboarding(employeeId, OnboardingStatus.IN_PROGRESS);
  }

  /** 入职引导完成。 */
  async markOnboardingDone(employeeId: string): Promise<EmployeeOnboarding | null> {
    return this.transitionOnboarding(employeeId, OnboardingStatus.DONE);
  }

  /** 入职引导跳过。 */
  async markOnboardingSkipped(employeeId: string): Promise<EmployeeOnboarding | null> {
    return this.transitionOnboarding(employeeId, OnboardingStatus.SKIPPED);
  }

  /** 落 pending onboarding 并 best-effort 自动创建专属助理（isActive=false）。 */
  async provisionOnboarding(employeeId: string): Promise<void> {
    await this.onboardingModel.create({ employeeId, status: OnboardingStatus.PENDING });
    try {
      const employee = await this.createAndBindExclusiveAssistant(employeeId);
      if (employee?.exclusiveAssistantAgentId) {
        await this.onboardingModel.updateOne(
          { employeeId },
          { assistantAgentId: employee.exclusiveAssistantAgentId },
        ).exec();
      }
    } catch (error) {
      this.logger.warn(`Exclusive assistant auto-create failed for ${employeeId}: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
  }

  /** 迁移 onboarding 状态；记录不存在返回 null。 */
  private async transitionOnboarding(employeeId: string, status: OnboardingStatus): Promise<EmployeeOnboarding | null> {
    const doc = await this.onboardingModel.findOne({ employeeId }).exec();
    if (!doc) return null;
    doc.status = status;
    doc.updatedAt = new Date();
    await doc.save();
    return doc;
  }

  /**
   * 获取员工的会议实体ID（用于参加会议）
   */
  async getMeetingEntityId(employeeId: string): Promise<{ type: EmployeeType; id: string; name: string } | null> {
    const employee = await this.employeeModel.findOne({ id: employeeId }).exec();
    if (!employee) return null;

    if (employee.type !== EmployeeType.HUMAN) {
      return null;
    }

    // 如果允许AI代理且设置了代理Agent，使用Agent ID
    if (employee.allowAIProxy && employee.aiProxyAgentId) {
      const agent = await this.agentClientService.getAgent(employee.aiProxyAgentId);
      return {
        type: EmployeeType.AGENT,
        id: employee.aiProxyAgentId,
        name: agent?.name || employee.name || 'AI Proxy',
      };
    }

    // 否则使用人类员工ID
    return {
      type: EmployeeType.HUMAN,
      id: employeeId,
      name: employee.name || 'Unknown',
    };
  }
}
