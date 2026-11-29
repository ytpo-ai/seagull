import { Body, Controller, Get, Post } from '@nestjs/common';
import { BootstrapCommandType } from '@libs/common';
import { BootstrapService } from './bootstrap.service';

/**
 * 系统启动初始化 API（公开，无 GatewayAuthGuard）：
 * - GET  /api/bootstrap/status     三态判定（uninitialized / migrating / ready）
 * - POST /api/bootstrap/commands   下发初始化命令到 Redis 队列
 */
@Controller('api/bootstrap')
export class BootstrapController {
  constructor(private readonly bootstrapService: BootstrapService) {}

  @Get('status')
  status() {
    return this.bootstrapService.getStatus();
  }

  @Post('commands')
  commands(@Body() body: { commandType: BootstrapCommandType; payload?: Record<string, unknown> }) {
    return this.bootstrapService.dispatch(body?.commandType, body?.payload);
  }
}
