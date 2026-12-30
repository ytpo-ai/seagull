import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, isValidObjectId } from 'mongoose';
import type { Request } from 'express';
import type { GatewayUserContext } from '@libs/contracts';
import { Agent, AgentDocument } from '../../schemas/agent.schema';
import { AgentRole, AgentRoleDocument } from '../../schemas/agent-role.schema';
import { ConnectorClientService, RockListQuery } from './connector-client/connector-client.service';
import { SeatClaimService } from './seat-claim/seat-claim.service';
import { isClaimableRoleTier } from './contracts/role-tier.resolver';

type InternalRequest = Request & { userContext?: GatewayUserContext };

/**
 * Connector 内部管理端点（Web UI 用，经 gateway 员工 JWT 鉴权 + 签名上下文）。
 * - 与外部 `/v1/connectors/*` 区分：employeeId 一律取自 `req.userContext`，不接受 body 透传。
 * - clients：员工级 Connector Key 的生成 / 列表 / 吊销。
 * - claims：agent bot 的认领 / 释放 / 查询（认领范围受 isClaimableRoleTier 约束）。
 */
@Controller('connectors')
export class ConnectorsInternalController {
  /** 系统管理员角色：可代其他成员分配 bot。 */
  private static readonly ADMIN_ROLES = new Set(['founder', 'co_founder', 'ceo', 'cto']);

  constructor(
    private readonly connectorClientService: ConnectorClientService,
    private readonly seatClaimService: SeatClaimService,
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
    @InjectModel(AgentRole.name) private readonly agentRoleModel: Model<AgentRoleDocument>,
  ) {}

  // ---- Connector Key (clients) ----

  @Post('clients')
  register(@Body() body: { name?: string }, @Req() req: InternalRequest) {
    return this.connectorClientService.register(this.resolveEmployeeId(req), body?.name || '');
  }

  @Get('clients')
  listClients(@Req() req: InternalRequest) {
    return this.connectorClientService.listByEmployee(this.resolveEmployeeId(req));
  }

  /** REQ-0079：Rock 管理列表（所有成员可见全部 Rock）。 */
  @Get('clients/all')
  listAllClients(@Query() query: RockListQuery) {
    return this.connectorClientService.listAll(query);
  }

  /** REQ-0079：Rock 详情（所有成员可见）。 */
  @Get('clients/:clientId')
  getClient(@Param('clientId') clientId: string) {
    return this.connectorClientService.getDetail(clientId);
  }

  @Delete('clients/:clientId')
  revoke(@Param('clientId') clientId: string, @Req() req: InternalRequest) {
    return this.connectorClientService.revoke(clientId, this.resolveEmployeeId(req));
  }

  // ---- 认领 (claims) ----

  @Get('claims')
  listMyClaims(@Req() req: InternalRequest) {
    return this.seatClaimService.listByEmployee(this.resolveEmployeeId(req));
  }

  @Get('claims/all')
  async listAllClaims() {
    const [claims, claimableAgentIds] = await Promise.all([
      this.seatClaimService.listAll(),
      this.listClaimableAgentIds(),
    ]);
    return { claims, claimableAgentIds };
  }

  /** 指定员工（缺省当前用户）可见的执行 bot（专属助理 + 认领 bot），供「任务分配」下拉。 */
  @Get('employee-bots')
  listEmployeeBots(@Query('employeeId') employeeId: string | undefined, @Req() req: InternalRequest) {
    const targetId = String(employeeId || '').trim() || this.resolveEmployeeId(req);
    return this.seatClaimService.listVisibleBots(targetId);
  }

  @Post('claims')
  async claim(@Body() body: { agentBotId: string; employeeId?: string }, @Req() req: InternalRequest) {
    const requesterId = this.resolveEmployeeId(req);
    const targetId = String(body?.employeeId || '').trim() || requesterId;
    if (targetId !== requesterId) {
      this.assertAdmin(req);
    }
    await this.assertClaimable(body?.agentBotId);
    return this.seatClaimService.claim(body.agentBotId, targetId);
  }

  @Delete('claims/:agentBotId')
  release(@Param('agentBotId') agentBotId: string, @Req() req: InternalRequest) {
    return this.seatClaimService.release(agentBotId, this.resolveEmployeeId(req));
  }

  /** REQ-0279：工作交接（from = 当前员工；管理员可经 fromEmployeeId 代他人交接）。 */
  @Post('claims/:agentBotId/handoff')
  async handoff(
    @Param('agentBotId') agentBotId: string,
    @Body() body: { toEmployeeId?: string; fromEmployeeId?: string },
    @Req() req: InternalRequest,
  ) {
    const requesterId = this.resolveEmployeeId(req);
    const toEmployeeId = String(body?.toEmployeeId || '').trim();
    if (!toEmployeeId) {
      throw new BadRequestException('toEmployeeId is required');
    }
    const requestedFrom = String(body?.fromEmployeeId || '').trim();
    let fromEmployeeId = requesterId;
    if (requestedFrom && requestedFrom !== requesterId) {
      this.assertAdmin(req);
      fromEmployeeId = requestedFrom;
    }
    return this.seatClaimService.handoff(agentBotId, fromEmployeeId, toEmployeeId);
  }

  // ---- helpers ----

  private resolveEmployeeId(req: InternalRequest): string {
    const employeeId = String(req.userContext?.employeeId || '').trim();
    if (!employeeId) {
      throw new ForbiddenException('Missing employee identity in internal context');
    }
    return employeeId;
  }

  /** 系统管理员校验：非管理员代他人分配时拒绝。 */
  private assertAdmin(req: InternalRequest): void {
    if (!this.isAdmin(req)) {
      throw new ForbiddenException('Only system admin can assign a bot to another member');
    }
  }

  /** 是否为系统管理员（founder/co_founder/ceo/cto）。 */
  private isAdmin(req: InternalRequest): boolean {
    const role = String(req.userContext?.role || '').trim();
    return ConnectorsInternalController.ADMIN_ROLES.has(role);
  }

  /** 认领范围校验：REQ-0279 claimable=false 不可认领；CONNECTOR_REQ-005 core_kernel 不可认领。 */
  private async assertClaimable(agentBotId?: string): Promise<void> {
    const agentId = String(agentBotId || '').trim();
    if (!agentId) {
      throw new BadRequestException('agentBotId is required');
    }
    const agent = await this.agentModel.findOne(this.buildAgentLookup(agentId)).lean().exec();
    if (!agent) {
      throw new NotFoundException(`Agent not found: ${agentId}`);
    }
    if (agent.claimable === false) {
      throw new ForbiddenException(`Agent '${agentId}' is not claimable`);
    }
    const role = await this.agentRoleModel.findOne({ id: agent.roleId }).lean().exec();
    if (!role || !isClaimableRoleTier(role.code)) {
      throw new ForbiddenException(`Agent '${agentId}' is not claimable`);
    }
  }

  private async listClaimableAgentIds(): Promise<string[]> {
    const [agents, roles] = await Promise.all([
      this.agentModel.find({ isActive: { $ne: false } }).lean().exec(),
      this.agentRoleModel.find().lean().exec(),
    ]);
    const roleCodeById = new Map<string, string>();
    for (const role of roles) {
      if (role.id) roleCodeById.set(role.id, role.code);
    }
    return agents
      .filter((agent) => agent.claimable !== false && isClaimableRoleTier(roleCodeById.get(agent.roleId)))
      .map((agent) => this.publicAgentId(agent))
      .filter((id): id is string => Boolean(id));
  }

  private buildAgentLookup(agentId: string): Record<string, unknown> {
    if (isValidObjectId(agentId)) {
      return { $or: [{ _id: agentId }, { id: agentId }] };
    }
    return { id: agentId };
  }

  private publicAgentId(agent: { id?: string; _id?: unknown }): string {
    if (agent.id) return agent.id;
    const objectId = (agent as { _id?: { toString?: () => string } })._id;
    return objectId?.toString?.() || '';
  }
}
