import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Agent, AgentDocument } from '../../../schemas/agent.schema';
import { Employee, EmployeeDocument } from '../../../../../../src/shared/schemas/employee.schema';
import { SeatClaim, SeatClaimDocument } from '../../../schemas/seat-claim.schema';
import { InternalApiClient } from '../internal-api-client.service';
import { ToolExecutionContext } from '../tool-execution-context.type';

/**
 * 项目上下文工具处理器（REQ-0262）：
 * 一次返回项目基础信息 + 成员（带姓名、区分管理员）+ 项目专属可用 bot（带能力），
 * 供创建任务 / 编排选人使用。
 *
 * 成员访问校验复用根后端 `GET /projects/:id`：按调用者员工身份（relayed 员工 /
 * actor 员工 / bot 认领员工）签名调用，非项目成员会被后端拒绝；未认领且无员工上下文时
 * 按服务默认上下文调用，后端同样会视为非成员拒绝（fail-closed）。
 */
@Injectable()
export class ProjectToolHandler {
  private readonly logger = new Logger(ProjectToolHandler.name);

  constructor(
    private readonly internalApiClient: InternalApiClient,
    @InjectModel(Employee.name) private readonly employeeModel: Model<EmployeeDocument>,
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
    @InjectModel(SeatClaim.name) private readonly seatClaimModel: Model<SeatClaimDocument>,
  ) {}

  async show(parameters: any, agentId?: string, executionContext?: ToolExecutionContext): Promise<any> {
    const projectId = String(parameters?.projectId || '').trim();
    if (!projectId) {
      throw new Error('project.show requires projectId');
    }

    const actorEmployeeId = await this.resolveActorEmployeeId(agentId, executionContext);
    const project = await this.internalApiClient.getProject(projectId, actorEmployeeId);
    if (!project?.id) {
      throw new Error(`project not found: ${projectId}`);
    }

    const memberIds = this.normalizeIds(project.memberIds);
    const adminIdSet = new Set(this.normalizeIds(project.adminIds));
    // adminIds ⊆ memberIds 是项目侧不变量，这里做并集兜底，保证管理员一定出现在 members 中。
    const allMemberIds = Array.from(new Set([...memberIds, ...adminIdSet]));

    const employees = allMemberIds.length
      ? await this.employeeModel
          .find({ id: { $in: allMemberIds } })
          .select({ id: 1, name: 1 })
          .lean()
          .exec()
      : [];
    const nameMap = new Map<string, string>();
    for (const employee of employees as Array<{ id?: string; name?: string }>) {
      const employeeId = String(employee?.id || '').trim();
      if (employeeId) {
        nameMap.set(employeeId, String(employee?.name || employeeId));
      }
    }
    const members = allMemberIds.map((employeeId) => ({
      employeeId,
      name: nameMap.get(employeeId) || employeeId,
      isAdmin: adminIdSet.has(employeeId),
    }));

    const botDocs = await this.agentModel
      .find({ isActive: true, projectId })
      .select({ id: 1, no: 1, name: 1, capabilities: 1, projectId: 1 })
      .lean()
      .exec();
    const bots = (botDocs as Array<Record<string, any>>).map((bot) => ({
      id: String(bot?.id || bot?._id || '').trim(),
      no: String(bot?.no || '').trim(),
      name: String(bot?.name || '').trim(),
      capabilities: Array.isArray(bot?.capabilities) ? bot.capabilities.map((item: unknown) => String(item)) : [],
      projectId: String(bot?.projectId || projectId).trim(),
    }));

    this.logger.log(
      `[project_show] projectId=${projectId} actor=${actorEmployeeId || '(unknown)'} members=${members.length} bots=${bots.length}`,
    );
    return {
      id: String(project.id),
      name: String(project.name || ''),
      slug: String(project.slug || ''),
      description: String(project.description || ''),
      members,
      bots,
    };
  }

  /**
   * 解析调用者对应的员工身份（用于成员访问校验）：
   * 1. relayed 模式的员工（connector 归属员工）最权威；
   * 2. 工具调用上下文里的显式 actor 员工（tool.controller 在 agent-api-key 模式会回退为 agentId，需排除）；
   * 3. agent bot 的认领员工（seat_claims.agentBotId → employeeId）。
   */
  private async resolveActorEmployeeId(
    agentId?: string,
    executionContext?: ToolExecutionContext,
  ): Promise<string | undefined> {
    const relayedEmployeeId = String(executionContext?.auth?.employeeId || '').trim();
    if (relayedEmployeeId) {
      return relayedEmployeeId;
    }

    const normalizedAgentId = String(agentId || '').trim();
    const actorEmployeeId = String(executionContext?.actor?.employeeId || '').trim();
    if (actorEmployeeId && actorEmployeeId !== normalizedAgentId) {
      return actorEmployeeId;
    }

    if (!normalizedAgentId) {
      return undefined;
    }
    const claim = await this.seatClaimModel
      .findOne({ agentBotId: normalizedAgentId })
      .select({ employeeId: 1 })
      .lean()
      .exec();
    const claimedEmployeeId = String((claim as { employeeId?: unknown } | null)?.employeeId || '').trim();
    return claimedEmployeeId || undefined;
  }

  private normalizeIds(value: unknown): string[] {
    if (!Array.isArray(value)) {
      return [];
    }
    return Array.from(new Set(value.map((item) => String(item || '').trim()).filter(Boolean)));
  }
}
