import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as crypto from 'crypto';
import { Project, ProjectDocument } from '../../shared/schemas/project.schema';
import {
  ProjectApiKey,
  ProjectApiKeyDocument,
} from '../../shared/schemas/project-api-key.schema';
import { Employee, EmployeeDocument } from '../../shared/schemas/employee.schema';
import { CreateProjectDto, UpdateProjectDto, CreateApiKeyDto, AssignAgentDto, AddMemberDto } from './dto/project.dto';
import { getTierByEmployeeRole, normalizeAgentRoleTier } from '../../shared/role-tier';
import { GatewayUserContext } from '@libs/contracts';
import { AgentClientService } from '../agents-client/agent-client.service';
import type { Agent } from '../../shared/types';

export interface ProjectResponse {
  id: string;
  name: string;
  slug?: string;
  description?: string;
  localDirectory?: string;
  externalLink?: string;
  adminIds: string[];
  memberIds: string[];
  isActive: boolean;
  botCount?: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ProjectApiKeyResponse {
  id: string;
  projectId: string;
  name: string;
  keyPrefix: string;
  agentIds: string[];
  isActive: boolean;
  lastUsedAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(
    @InjectModel(Project.name) private projectModel: Model<ProjectDocument>,
    @InjectModel(ProjectApiKey.name) private projectApiKeyModel: Model<ProjectApiKeyDocument>,
    @InjectModel(Employee.name) private employeeModel: Model<EmployeeDocument>,
    private readonly agentClientService: AgentClientService,
  ) {}

  // ==================== 权限辅助 ====================

  /** 判断当前用户是否为系统管理员（admin tier）；null 视为内部调用 */
  private async isSystemAdmin(userContext: GatewayUserContext | null): Promise<boolean> {
    if (!userContext) return true;
    const employee = await this.employeeModel.findOne({ id: userContext.employeeId }).exec();
    if (!employee) return false;
    return normalizeAgentRoleTier(employee.tier) === 'admin' || getTierByEmployeeRole(employee.role) === 'admin';
  }

  /** 获取当前用户有权限访问的项目 ID 列表；null 视为全部 */
  private async getAccessibleProjectIds(userContext: GatewayUserContext | null): Promise<string[]> {
    if (!userContext) {
      const projects = await this.projectModel.find().select({ _id: 1 }).exec();
      return projects.map((p) => p._id.toString());
    }

    const employee = await this.employeeModel.findOne({ id: userContext.employeeId }).exec();
    if (!employee) return [];

    if (normalizeAgentRoleTier(employee.tier) === 'admin' || getTierByEmployeeRole(employee.role) === 'admin') {
      const projects = await this.projectModel.find().select({ _id: 1 }).exec();
      return projects.map((p) => p._id.toString());
    }

    const projects = await this.projectModel
      .find({
        $or: [
          { adminIds: userContext.employeeId },
          { memberIds: userContext.employeeId },
        ],
      })
      .select({ _id: 1 })
      .exec();
    return projects.map((p) => p._id.toString());
  }

  /** 校验用户是否有指定项目的访问权限；null 视为内部调用跳过 */
  private async assertProjectAccess(projectId: string, userContext: GatewayUserContext | null): Promise<void> {
    if (!userContext) return;

    if (await this.isSystemAdmin(userContext)) return;

    const project = await this.projectModel.findOne({ id: projectId }).exec();
    if (!project) {
      throw new NotFoundException('项目不存在');
    }

    if (!project.adminIds.includes(userContext.employeeId)) {
      throw new ForbiddenException('无权限访问该项目');
    }
  }

  /** 校验用户是否为项目成员（读权限）；null 视为内部调用跳过 */
  private async assertProjectMemberAccess(projectId: string, userContext: GatewayUserContext | null): Promise<void> {
    if (!userContext) return;

    if (await this.isSystemAdmin(userContext)) return;

    const project = await this.projectModel.findOne({ id: projectId }).exec();
    if (!project) {
      throw new NotFoundException('项目不存在');
    }

    const memberIds = project.memberIds || [];
    if (!memberIds.includes(userContext.employeeId) && !project.adminIds.includes(userContext.employeeId)) {
      throw new ForbiddenException('无权限访问该项目');
    }
  }

  // ==================== Project CRUD ====================

  async createProject(dto: CreateProjectDto): Promise<ProjectResponse> {
    const existing = await this.projectModel.findOne({ name: dto.name }).exec();
    if (existing) {
      throw new ConflictException(`项目 "${dto.name}" 已存在`);
    }

    const slug = slugifyName(dto.slug?.trim() || dto.name);
    if (slug) {
      const slugTaken = await this.projectModel.findOne({ slug }).exec();
      if (slugTaken) {
        throw new ConflictException(`项目 slug "${slug}" 已存在`);
      }
    }

    const adminIds = dto.adminIds || [];
    // 成员 = 显式成员 ∪ 管理员（保证 adminIds ⊆ memberIds）。
    const memberIds = Array.from(new Set([...(dto.memberIds || []), ...adminIds]));

    const project = new this.projectModel({
      name: dto.name,
      ...(slug ? { slug } : {}),
      description: dto.description,
      localDirectory: dto.localDirectory,
      externalLink: dto.externalLink,
      adminIds,
      memberIds,
      isActive: true,
      botAuthKey: this.generateBotAuthKey(),
    });

    const saved = await project.save();
    this.logger.log(`Created project: ${saved._id} - ${saved.name} (slug: ${saved.slug || '(none)'})`);
    return this.toProjectResponse(saved);
  }

  async getAllProjects(userContext: GatewayUserContext | null): Promise<ProjectResponse[]> {
    const accessibleIds = await this.getAccessibleProjectIds(userContext);
    const projects = await this.projectModel
      .find({ _id: { $in: accessibleIds } })
      .sort({ createdAt: -1 })
      .exec();
    const botCountByProject = await this.countBotsByProject();
    return projects.map((p) => ({
      ...this.toProjectResponse(p),
      botCount: botCountByProject.get(p.id) || 0,
    }));
  }

  async getProject(projectId: string, userContext: GatewayUserContext | null): Promise<ProjectResponse> {
    await this.assertProjectMemberAccess(projectId, userContext);
    const project = await this.projectModel.findOne({ id: projectId }).exec();
    if (!project) {
      throw new NotFoundException('项目不存在');
    }
    return this.toProjectResponse(project);
  }

  async updateProject(
    projectId: string,
    dto: UpdateProjectDto,
    userContext: GatewayUserContext | null,
  ): Promise<ProjectResponse> {
    await this.assertProjectAccess(projectId, userContext);

    if (dto.name) {
      const existing = await this.projectModel.findOne({
        name: dto.name,
        id: { $ne: projectId },
      }).exec();
      if (existing) {
        throw new ConflictException(`项目 "${dto.name}" 已存在`);
      }
    }

    const update: Record<string, unknown> = {};
    if (dto.name !== undefined) update.name = dto.name;
    if (dto.description !== undefined) update.description = dto.description;
    if (dto.localDirectory !== undefined) update.localDirectory = dto.localDirectory;
    if (dto.externalLink !== undefined) update.externalLink = dto.externalLink;
    if (dto.adminIds !== undefined) update.adminIds = dto.adminIds;
    if (dto.memberIds !== undefined) {
      // 成员必须包含全部管理员（adminIds ⊆ memberIds）。
      const adminIds = dto.adminIds !== undefined
        ? dto.adminIds
        : ((await this.projectModel.findOne({ id: projectId }).select({ adminIds: 1 }).lean().exec())?.adminIds || []);
      update.memberIds = Array.from(new Set([...dto.memberIds, ...adminIds]));
    }
    if (dto.isActive !== undefined) update.isActive = dto.isActive;

    // slug 仅在显式提供时变更：非空则规范化并校验唯一，空则清空（回退 ObjectId 目录名）。
    if (dto.slug !== undefined) {
      const slug = slugifyName(dto.slug);
      if (slug) {
        const slugTaken = await this.projectModel.findOne({ slug, id: { $ne: projectId } }).exec();
        if (slugTaken) {
          throw new ConflictException(`项目 slug "${slug}" 已存在`);
        }
        update.slug = slug;
      } else {
        update.slug = null;
      }
    }

    update.updatedAt = new Date();

    const updated = await this.projectModel.findOneAndUpdate(
      { id: projectId },
      update,
      { new: true },
    ).exec();

    if (!updated) {
      throw new NotFoundException('项目不存在');
    }

    this.logger.log(`Updated project: ${updated._id}`);
    return this.toProjectResponse(updated);
  }

  async deleteProject(projectId: string, userContext: GatewayUserContext | null): Promise<void> {
    const isSysAdmin = await this.isSystemAdmin(userContext);
    if (!isSysAdmin) {
      throw new ForbiddenException('只有系统管理员可以删除项目');
    }

    const result = await this.projectModel.findOneAndDelete({ id: projectId }).exec();
    if (!result) {
      throw new NotFoundException('项目不存在');
    }

    await this.projectApiKeyModel.deleteMany({ projectId }).exec();
    this.logger.log(`Deleted project: ${projectId}`);
  }

  // ==================== Agent 分配 ====================

  async assignAgent(
    projectId: string,
    dto: AssignAgentDto,
    userContext: GatewayUserContext | null,
  ): Promise<{ project: ProjectResponse; agent: any }> {
    await this.assertProjectAccess(projectId, userContext);

    if (!dto.agentId) {
      throw new BadRequestException('agentId 不能为空');
    }

    const agent = await this.agentClientService.getAgent(dto.agentId);
    if (!agent) {
      throw new NotFoundException(`Agent ${dto.agentId} 不存在`);
    }

    // REQ-0165：bot 项目独占——已归属其他项目的 bot 不可再分配，除非显式解绑。
    if (agent.projectId && agent.projectId !== projectId) {
      throw new BadRequestException(
        `Agent ${dto.agentId} 已归属项目 ${agent.projectId}，需先解除绑定后再分配`,
      );
    }

    const projectRole = dto.projectRole || agent.projectRole || 'member';
    const updatedAgent = await this.agentClientService.updateAgent(dto.agentId, {
      projectId,
      projectRole,
    } as any);

    const project = await this.projectModel.findOne({ id: projectId }).exec();
    if (!project) {
      throw new NotFoundException('项目不存在');
    }

    this.logger.log(`Agent ${dto.agentId} assigned to project ${projectId} (role=${projectRole})`);
    return {
      project: this.toProjectResponse(project),
      agent: updatedAgent,
    };
  }

  async removeAgent(
    projectId: string,
    agentId: string,
    userContext: GatewayUserContext | null,
  ): Promise<{ project: ProjectResponse; agent: any }> {
    await this.assertProjectAccess(projectId, userContext);

    const agent = await this.agentClientService.getAgent(agentId);
    if (!agent) {
      throw new NotFoundException(`Agent ${agentId} 不存在`);
    }
    if (agent.projectId !== projectId) {
      throw new BadRequestException(`Agent ${agentId} 不属于项目 ${projectId}`);
    }

    // 解绑：清空 projectId 与 projectRole，回到全局 Agent。
    const updatedAgent = await this.agentClientService.updateAgent(agentId, {
      projectId: null,
      projectRole: undefined,
    } as any);

    const project = await this.projectModel.findOne({ id: projectId }).exec();
    if (!project) {
      throw new NotFoundException('项目不存在');
    }

    this.logger.log(`Agent ${agentId} removed from project ${projectId}`);
    return {
      project: this.toProjectResponse(project),
      agent: updatedAgent,
    };
  }

  async getProjectAgents(projectId: string, userContext: GatewayUserContext | null): Promise<Agent[]> {
    await this.assertProjectMemberAccess(projectId, userContext);
    return this.agentClientService.getAllAgents({ projectId });
  }

  /** 设置项目内 bot 角色（manager/member）。 */
  async setAgentProjectRole(
    projectId: string,
    agentId: string,
    projectRole: 'manager' | 'member',
    userContext: GatewayUserContext | null,
  ): Promise<{ project: ProjectResponse; agent: any }> {
    await this.assertProjectAccess(projectId, userContext);

    const agent = await this.agentClientService.getAgent(agentId);
    if (!agent) {
      throw new NotFoundException(`Agent ${agentId} 不存在`);
    }
    if (agent.projectId !== projectId) {
      throw new BadRequestException(`Agent ${agentId} 不属于项目 ${projectId}`);
    }

    const updatedAgent = await this.agentClientService.updateAgent(agentId, { projectRole } as any);

    const project = await this.projectModel.findOne({ id: projectId }).exec();
    if (!project) {
      throw new NotFoundException('项目不存在');
    }

    this.logger.log(`Agent ${agentId} projectRole set to ${projectRole} in project ${projectId}`);
    return {
      project: this.toProjectResponse(project),
      agent: updatedAgent,
    };
  }

  // ==================== 项目成员管理（REQ-0165） ====================

  async listMembers(projectId: string, userContext: GatewayUserContext | null): Promise<{
    adminIds: string[];
    memberIds: string[];
  }> {
    await this.assertProjectMemberAccess(projectId, userContext);
    const project = await this.projectModel.findOne({ id: projectId }).exec();
    if (!project) {
      throw new NotFoundException('项目不存在');
    }
    return {
      adminIds: project.adminIds || [],
      memberIds: project.memberIds || [],
    };
  }

  async addMember(
    projectId: string,
    dto: AddMemberDto,
    userContext: GatewayUserContext | null,
  ): Promise<ProjectResponse> {
    await this.assertProjectAccess(projectId, userContext);

    const project = await this.projectModel.findOne({ id: projectId }).exec();
    if (!project) {
      throw new NotFoundException('项目不存在');
    }

    const memberIds = new Set(project.memberIds || []);
    memberIds.add(dto.employeeId);

    project.memberIds = Array.from(memberIds);
    project.updatedAt = new Date();
    await project.save();

    this.logger.log(`Added member ${dto.employeeId} to project ${projectId}`);
    return this.toProjectResponse(project);
  }

  async removeMember(
    projectId: string,
    employeeId: string,
    userContext: GatewayUserContext | null,
  ): Promise<ProjectResponse> {
    await this.assertProjectAccess(projectId, userContext);

    const project = await this.projectModel.findOne({ id: projectId }).exec();
    if (!project) {
      throw new NotFoundException('项目不存在');
    }

    if ((project.adminIds || []).includes(employeeId)) {
      throw new BadRequestException('管理员需先从 adminIds 移除后，方可移出成员');
    }

    project.memberIds = (project.memberIds || []).filter((id) => id !== employeeId);
    project.updatedAt = new Date();
    await project.save();

    this.logger.log(`Removed member ${employeeId} from project ${projectId}`);
    return this.toProjectResponse(project);
  }

  // ==================== API Key 管理 ====================

  private generateApiKey(): { rawKey: string; keyHash: string; keyPrefix: string } {
    const rawKey = `sk-proj-${crypto.randomBytes(24).toString('hex')}`;
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const keyPrefix = `sk-proj-${rawKey.slice(-4)}`;
    return { rawKey, keyHash, keyPrefix };
  }

  async createApiKey(
    projectId: string,
    dto: CreateApiKeyDto,
    userContext: GatewayUserContext | null,
  ): Promise<{ apiKey: ProjectApiKeyResponse; rawKey: string }> {
    await this.assertProjectAccess(projectId, userContext);

    const existing = await this.projectApiKeyModel.findOne({
      projectId,
      name: dto.name,
    }).exec();
    if (existing) {
      throw new ConflictException(`API Key "${dto.name}" 在该项目中已存在`);
    }

    const { rawKey, keyHash, keyPrefix } = this.generateApiKey();

    const apiKey = new this.projectApiKeyModel({
      projectId,
      name: dto.name,
      keyHash,
      keyPrefix,
      agentIds: dto.agentIds || [],
      isActive: true,
    });

    const saved = await apiKey.save();
    this.logger.log(`Created API Key for project ${projectId}: ${saved._id}`);

    return {
      apiKey: this.toApiKeyResponse(saved),
      rawKey,
    };
  }

  async getApiKeys(projectId: string, userContext: GatewayUserContext | null): Promise<ProjectApiKeyResponse[]> {
    await this.assertProjectAccess(projectId, userContext);
    const keys = await this.projectApiKeyModel
      .find({ projectId })
      .sort({ createdAt: -1 })
      .exec();
    return keys.map((k) => this.toApiKeyResponse(k));
  }

  async revokeApiKey(
    projectId: string,
    keyId: string,
    userContext: GatewayUserContext | null,
  ): Promise<void> {
    await this.assertProjectAccess(projectId, userContext);

    const key = await this.projectApiKeyModel.findOneAndUpdate(
      { id: keyId, projectId },
      { isActive: false, updatedAt: new Date() },
      { new: true },
    ).exec();

    if (!key) {
      throw new NotFoundException('API Key 不存在');
    }

    this.logger.log(`Revoked API Key ${keyId} in project ${projectId}`);
  }

  async verifyApiKey(rawKey: string): Promise<{ projectId: string; agentIds: string[] } | null> {
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const key = await this.projectApiKeyModel.findOne({
      keyHash,
      isActive: true,
    }).exec();

    if (!key) return null;

    await this.projectApiKeyModel.updateOne(
      { _id: key._id },
      { lastUsedAt: new Date() },
    ).exec();

    return {
      projectId: key.projectId,
      agentIds: key.agentIds,
    };
  }

  /**
   * 分配 plan / requirement / task 全局编号（PLAN-<NNNN> / REQ-<NNNN> / <slug>-<字母><数字>）。
   * 原子自增 `projects` 集合的 `planSeq` / `reqSeq` / `taskSeq` 字段（pipeline update），跨 workspace 唯一单调。
   * - `init` = 当前可用值（下一个要分配的编号）：`init` 大于已用最大编号时以 `init` 为起点（回填/追赶），
   *   否则从已用最大编号 +1 继续（幂等安全，不倒退）。缺省从 0001 起。
   * - `count` 缺省 1、上限 100。
   * - `kind === 'task'` 时额外返回 `slug`（项目 slug，缺省由调用方回退 projectId），
   *   `numbers` 为原始序号字符串（最终 `<slug>-<字母><数字>` 由 work-queue 服务拼接）。
   */
  async reserveNumber(
    projectId: string,
    kind: 'plan' | 'requirement' | 'task',
    count = 1,
    init?: number,
  ): Promise<{
    projectId: string;
    kind: string;
    startSeq: number;
    endSeq: number;
    numbers: string[];
    slug?: string;
  }> {
    const field = kind === 'plan' ? 'planSeq' : kind === 'requirement' ? 'reqSeq' : 'taskSeq';
    const n = Math.max(1, Math.min(100, Math.floor(Number(count) || 1)));
    const initValue = typeof init === 'number' && Number.isFinite(init) ? init : 0;

    // 起始编号 = max(已用最大编号 + 1, init)；init（当前可用值）更大时回填/追赶，否则正常自增。
    // 计数器字段存「已用最大编号」，故写入值 = 起始编号 + count - 1。
    const project = await this.projectModel.findOneAndUpdate(
      { id: projectId },
      [
        {
          $set: {
            [field]: {
              $add: [
                { $max: [{ $add: [{ $ifNull: [`$${field}`, 0] }, 1] }, initValue] },
                n - 1,
              ],
            },
          },
        },
      ],
      { new: true },
    );

    if (!project) {
      throw new NotFoundException(`项目不存在: ${projectId}`);
    }

    const endSeq = Number((project as any)[field] || 0);
    const startSeq = endSeq - n + 1;
    const numbers =
      kind === 'task'
        ? Array.from({ length: n }, (_, i) => String(startSeq + i))
        : Array.from({ length: n }, (_, i) => formatReservedNumber(kind, startSeq + i));

    const slug = kind === 'task' ? (String((project as any).slug || '').trim() || undefined) : undefined;

    return { projectId, kind, startSeq, endSeq, numbers, ...(slug ? { slug } : {}) };
  }

  // ==================== Bot Auth Key（REQ-0239） ====================

  /** 生成一枚项目 bot 认证根密钥：`sk-proj-` 前缀 + 32 字节随机 hex。 */
  private generateBotAuthKey(): string {
    return `sk-proj-${crypto.randomBytes(32).toString('hex')}`;
  }

  /**
   * 轮换项目的 botAuthKey，立即吊销旧 key 并返回新 key。
   * 仅项目管理员（或内部调用）可操作；新 key 只在此处明文返回一次，不落入通用项目响应。
   */
  async rotateBotAuthKey(
    projectId: string,
    userContext: GatewayUserContext | null,
  ): Promise<{ projectId: string; botAuthKey: string }> {
    await this.assertProjectAccess(projectId, userContext);

    const newKey = this.generateBotAuthKey();
    const updated = await this.projectModel.findOneAndUpdate(
      { id: projectId },
      { botAuthKey: newKey, updatedAt: new Date() },
      { new: true },
    ).exec();

    if (!updated) {
      throw new NotFoundException('项目不存在');
    }

    this.logger.log(`Rotated botAuthKey for project ${projectId}`);
    return { projectId, botAuthKey: newKey };
  }

  /**
   * 按项目 id 批量取 botAuthKey（内部专用，仅 connector 同步链路调用）。
   * 存量项目缺 key 时懒生成并回写，保证「创建时必生成」对历史数据同样成立。
   */
  async getBotAuthKeys(ids: string[]): Promise<Record<string, string>> {
    if (ids.length === 0) return {};

    const projects = await this.projectModel
      .find({ id: { $in: ids } })
      .select('+botAuthKey')
      .exec();

    const result: Record<string, string> = {};
    for (const project of projects) {
      if (!project.botAuthKey) {
        project.botAuthKey = this.generateBotAuthKey();
        await project.save();
      }
      result[project.id] = project.botAuthKey;
    }
    return result;
  }

  /**
   * 返回当前用户可见项目的 botAuthKey（内部接口，供 agents 服务 connector 同步）。
   * 复用既有可见性规则：null 上下文视为内部调用返回全部；否则按员工归属/管理员过滤。
   */
  async listProjectSecrets(
    userContext: GatewayUserContext | null,
  ): Promise<Array<{ id: string; botAuthKey: string }>> {
    const accessibleMongoIds = await this.getAccessibleProjectIds(userContext);
    const projects = await this.projectModel
      .find({ _id: { $in: accessibleMongoIds } })
      .select({ id: 1 })
      .lean()
      .exec();
    const ids = projects.map((p) => p.id);
    const keys = await this.getBotAuthKeys(ids);
    return ids
      .filter((id) => keys[id] !== undefined)
      .map((id) => ({ id, botAuthKey: keys[id] }));
  }

  // ==================== 响应格式化 ====================

  /** 按 projectId 聚合 bot 数；agents 服务异常时兜底返回空映射（不阻塞列表）。 */
  private async countBotsByProject(): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    try {
      const agents = await this.agentClientService.getAllAgents();
      for (const agent of agents) {
        if (agent.projectId) {
          map.set(agent.projectId, (map.get(agent.projectId) || 0) + 1);
        }
      }
    } catch (err) {
      this.logger.warn(`[project_bot_count_failed] ${err instanceof Error ? err.message : 'unknown'}`);
    }
    return map;
  }

  private toProjectResponse(project: ProjectDocument): ProjectResponse {
    return {
      id: project.id,
      name: project.name,
      slug: project.slug,
      description: project.description,
      localDirectory: project.localDirectory,
      externalLink: project.externalLink,
      adminIds: project.adminIds || [],
      memberIds: project.memberIds || [],
      isActive: project.isActive,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
    };
  }

  private toApiKeyResponse(apiKey: ProjectApiKeyDocument): ProjectApiKeyResponse {
    return {
      id: apiKey.id,
      projectId: apiKey.projectId,
      name: apiKey.name,
      keyPrefix: apiKey.keyPrefix,
      agentIds: apiKey.agentIds || [],
      isActive: apiKey.isActive,
      lastUsedAt: apiKey.lastUsedAt,
      createdAt: apiKey.createdAt,
      updatedAt: apiKey.updatedAt,
    };
  }
}

/**
 * 把项目名/手动 slug 转为 URL 安全的目录名：小写、保留 `[a-z0-9_-]`、其余替换为 `-`、去首尾 `-`。
 * 纯中文名会得到空串，调用方按「留空 → 回退 ObjectId」处理。
 */
export function slugifyName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** 编号格式化：PLAN-0294 / REQ-0222（补零 4 位，超 9999 自然进位）。 */
function formatReservedNumber(kind: 'plan' | 'requirement', seq: number): string {
  const prefix = kind === 'plan' ? 'PLAN' : 'REQ';
  return `${prefix}-${String(seq).padStart(4, '0')}`;
}
