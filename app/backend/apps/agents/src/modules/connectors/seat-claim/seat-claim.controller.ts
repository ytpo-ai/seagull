import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { SeatClaimService } from './seat-claim.service';

/**
 * 认领模型管理端点（D-033）。
 * - 排他认领 / 释放 / 显式交接由本控制器承接；employeeId 由请求体携带（v1 走 /v1 外部通道，鉴权同 work-queue）。
 * - `GET /v1/connectors/claims?employeeId=` 返回 `{ claims }`，即 Rock seagull-identity 下发认领关系的契约。
 */
@Controller('v1/connectors/claims')
export class SeatClaimController {
  constructor(private readonly seatClaimService: SeatClaimService) {}

  @Post()
  claim(@Body() body: { agentBotId: string; employeeId: string }) {
    return this.seatClaimService.claim(body.agentBotId, body.employeeId);
  }

  @Get()
  async list(@Query('employeeId') employeeId?: string) {
    if (!employeeId) {
      return { claims: [], assistants: [], onboarding: null };
    }
    const [claims, assistants, onboarding] = await Promise.all([
      this.seatClaimService.listByEmployee(employeeId),
      this.seatClaimService.listAssistants(employeeId),
      this.seatClaimService.getOnboarding(employeeId),
    ]);
    return { claims, assistants, onboarding };
  }

  @Get('resolve')
  resolve(@Query('agentBotId') agentBotId?: string) {
    return this.seatClaimService.findByBot(String(agentBotId || ''));
  }

  @Delete(':agentBotId')
  release(@Param('agentBotId') agentBotId: string, @Body() body: { employeeId: string }) {
    return this.seatClaimService.release(agentBotId, body.employeeId);
  }

  @Post(':agentBotId/handoff')
  handoff(
    @Param('agentBotId') agentBotId: string,
    @Body() body: { fromEmployeeId: string; toEmployeeId: string },
  ) {
    return this.seatClaimService.handoff(agentBotId, body.fromEmployeeId, body.toEmployeeId);
  }
}
