import { Controller, ForbiddenException, Get, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { GatewayUserContext } from '@libs/contracts';
import { LlmLogService, QueryLlmLogsParams } from './llm-log.service';

/**
 * LLM 转发日志查询端点（REQ-0136）：人类员工全局检索 bot 转发日志。
 * 鉴权复用网关注入的 `userContext`（`x-user-context`），无上下文抛 403。
 */
@Controller('llm-logs')
export class LlmLogController {
  constructor(private readonly llmLogService: LlmLogService) {}

  private getUserContext(req: Request & { userContext?: GatewayUserContext }): GatewayUserContext {
    const context = req.userContext;
    if (!context) {
      throw new ForbiddenException('Missing user context');
    }
    return context;
  }

  @Get()
  async list(@Req() req: Request & { userContext?: GatewayUserContext }, @Query() query: QueryLlmLogsParams) {
    this.getUserContext(req);
    const data = await this.llmLogService.query(query);
    return {
      success: true,
      data,
    };
  }
}
