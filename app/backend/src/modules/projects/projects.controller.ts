import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  BadRequestException,
  Param,
  Req,
  Logger,
} from '@nestjs/common';
import { GatewayUserContext } from '@libs/contracts';
import { decodeUserContext, verifyEncodedContext } from '@libs/auth';
import { ProjectsService } from './projects.service';
import {
  CreateProjectDto,
  UpdateProjectDto,
  CreateApiKeyDto,
  AssignAgentDto,
  AddMemberDto,
} from './dto/project.dto';

@Controller('projects')
export class ProjectsController {
  private readonly logger = new Logger(ProjectsController.name);

  constructor(private readonly projectsService: ProjectsService) {}

  /**
   * 从网关头中可选提取用户上下文（不强制，兼容内部调用）
   * 提取失败时返回 null，业务层按 "内部调用" 处理
   */
  private tryGetUserContext(req: any): GatewayUserContext | null {
    const encoded = req.headers['x-user-context'] as string | undefined;
    const signature = req.headers['x-user-signature'] as string | undefined;

    if (!encoded || !signature) {
      return null;
    }

    // 惰性读取密钥：模块级常量会在 ConfigModule 加载 .env 之前求值，
    // 导致永远取到默认值；这里改为每次请求时实时读取，与 gateway/agents 签名侧保持一致。
    const contextSecret = process.env.INTERNAL_CONTEXT_SECRET || 'internal-context-secret';
    if (!verifyEncodedContext(encoded, signature, contextSecret)) {
      this.logger.debug('User context signature verification failed, treating as internal call');
      return null;
    }

    const userContext = decodeUserContext(encoded);
    if (!userContext.employeeId) {
      return null;
    }

    return userContext;
  }

  // ==================== Project CRUD ====================

  @Post()
  async createProject(@Body() dto: CreateProjectDto, @Req() req: any) {
    return this.projectsService.createProject(dto);
  }

  @Get()
  async getAllProjects(@Req() req: any) {
    const userContext = this.tryGetUserContext(req);
    return this.projectsService.getAllProjects(userContext);
  }

  /**
   * 内部接口（REQ-0239）：返回当前用户可见项目的 botAuthKey，供 agents 服务 connector
   * `gateway/projects` 同步给 Rock。必须携带签名用户上下文（agents 服务经 x-user-context 调用），
   * 无上下文视为匿名，按无可见项目返回空数组，避免泄露全部项目密钥。
   * 注意：此路由必须在 `@Get(':id')` 之前声明，否则会被参数路由吞掉。
   */
  @Get('bot-auth-keys')
  async getBotAuthKeys(@Req() req: any) {
    const userContext = this.tryGetUserContext(req);
    if (!userContext) {
      return [];
    }
    return this.projectsService.listProjectSecrets(userContext);
  }

  @Get(':id')
  async getProject(@Param('id') id: string, @Req() req: any) {
    const userContext = this.tryGetUserContext(req);
    return this.projectsService.getProject(id, userContext);
  }

  /** 轮换项目 botAuthKey（REQ-0239）：返回新 key，旧 key 立即失效。 */
  @Post(':id/bot-auth-key/rotate')
  async rotateBotAuthKey(@Param('id') id: string, @Req() req: any) {
    const userContext = this.tryGetUserContext(req);
    return this.projectsService.rotateBotAuthKey(id, userContext);
  }

  /** 编号分配（PLAN-0294 / REQ-0255）：agents 服务经内部签名调用；无签名视为内部调用兼容。 */
  @Post(':id/reserve-number')
  async reserveNumber(
    @Param('id') id: string,
    @Body() body: { kind: 'plan' | 'requirement' | 'task'; count?: number; init?: number },
    @Req() req: any,
  ) {
    if (body?.kind !== 'plan' && body?.kind !== 'requirement' && body?.kind !== 'task') {
      throw new BadRequestException('kind must be plan, requirement or task');
    }
    return this.projectsService.reserveNumber(id, body.kind, body.count, body.init);
  }

  @Put(':id')
  async updateProject(
    @Param('id') id: string,
    @Body() dto: UpdateProjectDto,
    @Req() req: any,
  ) {
    const userContext = this.tryGetUserContext(req);
    return this.projectsService.updateProject(id, dto, userContext);
  }

  @Delete(':id')
  async deleteProject(@Param('id') id: string, @Req() req: any) {
    const userContext = this.tryGetUserContext(req);
    await this.projectsService.deleteProject(id, userContext);
    return { message: '项目已删除' };
  }

  // ==================== Agent 分配 ====================

  @Get(':id/agents')
  async getProjectAgents(@Param('id') projectId: string, @Req() req: any) {
    const userContext = this.tryGetUserContext(req);
    return this.projectsService.getProjectAgents(projectId, userContext);
  }

  @Post(':id/agents')
  async assignAgent(
    @Param('id') projectId: string,
    @Body() dto: AssignAgentDto,
    @Req() req: any,
  ) {
    const userContext = this.tryGetUserContext(req);
    return this.projectsService.assignAgent(projectId, dto, userContext);
  }

  @Delete(':id/agents/:agentId')
  async removeAgent(
    @Param('id') projectId: string,
    @Param('agentId') agentId: string,
    @Req() req: any,
  ) {
    const userContext = this.tryGetUserContext(req);
    return this.projectsService.removeAgent(projectId, agentId, userContext);
  }

  @Put(':id/agents/:agentId/role')
  async setAgentProjectRole(
    @Param('id') projectId: string,
    @Param('agentId') agentId: string,
    @Body() body: { projectRole: 'manager' | 'member' },
    @Req() req: any,
  ) {
    const userContext = this.tryGetUserContext(req);
    return this.projectsService.setAgentProjectRole(projectId, agentId, body.projectRole, userContext);
  }

  // ==================== 项目成员管理（REQ-0165） ====================

  @Get(':id/members')
  async listMembers(@Param('id') projectId: string, @Req() req: any) {
    const userContext = this.tryGetUserContext(req);
    return this.projectsService.listMembers(projectId, userContext);
  }

  @Post(':id/members')
  async addMember(
    @Param('id') projectId: string,
    @Body() dto: AddMemberDto,
    @Req() req: any,
  ) {
    const userContext = this.tryGetUserContext(req);
    return this.projectsService.addMember(projectId, dto, userContext);
  }

  @Delete(':id/members/:employeeId')
  async removeMember(
    @Param('id') projectId: string,
    @Param('employeeId') employeeId: string,
    @Req() req: any,
  ) {
    const userContext = this.tryGetUserContext(req);
    return this.projectsService.removeMember(projectId, employeeId, userContext);
  }

  // ==================== API Key 管理 ====================

  @Post(':id/api-keys')
  async createApiKey(
    @Param('id') projectId: string,
    @Body() dto: CreateApiKeyDto,
    @Req() req: any,
  ) {
    const userContext = this.tryGetUserContext(req);
    return this.projectsService.createApiKey(projectId, dto, userContext);
  }

  @Get(':id/api-keys')
  async getApiKeys(@Param('id') projectId: string, @Req() req: any) {
    const userContext = this.tryGetUserContext(req);
    return this.projectsService.getApiKeys(projectId, userContext);
  }

  @Delete(':id/api-keys/:keyId')
  async revokeApiKey(
    @Param('id') projectId: string,
    @Param('keyId') keyId: string,
    @Req() req: any,
  ) {
    const userContext = this.tryGetUserContext(req);
    await this.projectsService.revokeApiKey(projectId, keyId, userContext);
    return { message: 'API Key 已撤销' };
  }
}