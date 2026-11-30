import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { BootstrapCommandType } from '@libs/common';
import { BootstrapService } from './bootstrap.service';
import { DispatchBootstrapCommandDto } from './bootstrap.dto';

/**
 * 系统启动初始化 API（公开，无 GatewayAuthGuard；legacy 全局前缀 api）：
 * - GET  /api/bootstrap/status         三态判定（uninitialized / migrating / ready）
 * - GET  /api/bootstrap/summary        seed 落地数量（bot/skill/tool/project/task）
 * - GET  /api/bootstrap/models         已同步模型列表（供渠道步骤选模型）
 * - GET  /api/bootstrap/team/:team     团队模版（bot 名称/角色/职能，供团队步骤展示卡片）
 * - POST /api/bootstrap/commands       下发初始化命令到 Redis 队列
 */
@Controller('bootstrap')
export class BootstrapController {
  constructor(private readonly bootstrapService: BootstrapService) {}

  @Get('status')
  status() {
    return this.bootstrapService.getStatus();
  }

  @Get('summary')
  summary() {
    return this.bootstrapService.getSummary();
  }

  @Get('models')
  models(
    @Query('keyword') keyword?: string,
    @Query('provider') provider?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.bootstrapService.listModels({
      keyword,
      provider,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Get('team/:team')
  team(@Param('team') team: string) {
    return this.bootstrapService.listTeamTemplate(team);
  }

  @Post('commands')
  commands(@Body() body: DispatchBootstrapCommandDto) {
    return this.bootstrapService.dispatch(body?.commandType as BootstrapCommandType, body?.payload);
  }
}
