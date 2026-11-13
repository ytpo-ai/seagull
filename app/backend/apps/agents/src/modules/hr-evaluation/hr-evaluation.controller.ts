import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { HrEvaluationService } from './hr-evaluation.service';
import type { RunMetrics } from './contracts/hr-evaluation.types';

/**
 * HR 考核管理端点（面向 HR/高管）。鉴权由网关 + 全局守卫承担（与 skills 一致）。
 */
@Controller('hr/evaluations')
export class HrEvaluationController {
  constructor(private readonly hrEvaluationService: HrEvaluationService) {}

  @Get()
  list(
    @Query('agentId') agentId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.hrEvaluationService.list(agentId, {
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Post('evaluate')
  evaluate(
    @Body()
    body: {
      agentId: string;
      runs: RunMetrics[];
      evaluator?: 'human' | 'hr-bot';
      periodFrom?: string;
      periodTo?: string;
    },
  ) {
    return this.hrEvaluationService.evaluateAgent({
      agentId: body.agentId,
      evaluator: body.evaluator,
      runs: body.runs,
      periodFrom: body.periodFrom,
      periodTo: body.periodTo,
    });
  }

  @Post('memory-weight')
  applyMemoryWeight(
    @Body()
    body: {
      adjustments: Array<{ memoryId: string; outcomeScore?: number; importance?: number }>;
    },
  ) {
    return this.hrEvaluationService.applyMemoryWeight(body.adjustments || []);
  }
}
