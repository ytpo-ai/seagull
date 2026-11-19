import { Body, Controller, Param, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { GatewayUserContext } from '@libs/contracts';
import { SkillLifecycleOperator, SkillLifecycleService } from './skill-lifecycle.service';
import { SkillSynthesisService, SynthesizeCandidateInput } from './skill-synthesis.service';

/**
 * Skill 生命周期 + HR 提炼端点（D-025）：candidate → 审核 → active → deprecated。
 * 权限：人类员工均可审核/弃用；agent bot 仅 HR 总监经 skill 工具审核（工具暂未创建，待另立）。
 * 审核/弃用动作写入系统操作日志（OperationLog）。
 */
@Controller('skills')
export class SkillLifecycleController {
  constructor(
    private readonly lifecycleService: SkillLifecycleService,
    private readonly synthesisService: SkillSynthesisService,
  ) {}

  @Post(':id/review')
  review(
    @Param('id') id: string,
    @Body() body: { action: 'promote' | 'reject' },
    @Req() req: Request & { userContext?: GatewayUserContext },
  ) {
    const operator = this.resolveOperator(req);
    if (body.action === 'reject') {
      return this.lifecycleService.reject(id, operator);
    }
    return this.lifecycleService.promote(id, operator);
  }

  @Post(':id/deprecate')
  deprecate(@Param('id') id: string, @Req() req: Request & { userContext?: GatewayUserContext }) {
    return this.lifecycleService.deprecate(id, this.resolveOperator(req));
  }

  @Post('synthesize')
  synthesize(@Body() body: SynthesizeCandidateInput) {
    return this.synthesisService.synthesizeCandidate(body);
  }

  @Post('migrate-statuses')
  migrateStatuses() {
    return this.lifecycleService.migrateLegacyStatuses();
  }

  private resolveOperator(req: Request & { userContext?: GatewayUserContext }): SkillLifecycleOperator {
    const employeeId = String(req.userContext?.employeeId || '').trim();
    return { employeeId: employeeId || undefined };
  }
}
