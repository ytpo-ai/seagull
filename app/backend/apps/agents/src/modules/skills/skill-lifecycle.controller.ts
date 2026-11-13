import { Body, Controller, Param, Post } from '@nestjs/common';
import { SkillLifecycleService } from './skill-lifecycle.service';
import { SkillSynthesisService, SynthesizeCandidateInput } from './skill-synthesis.service';

/**
 * Skill 生命周期 + HR 提炼端点（D-025）：candidate → 审核 → active → deprecated。
 */
@Controller('skills')
export class SkillLifecycleController {
  constructor(
    private readonly lifecycleService: SkillLifecycleService,
    private readonly synthesisService: SkillSynthesisService,
  ) {}

  @Post(':id/review')
  review(@Param('id') id: string, @Body() body: { action: 'promote' | 'reject' }) {
    if (body.action === 'reject') {
      return this.lifecycleService.reject(id);
    }
    return this.lifecycleService.promote(id);
  }

  @Post(':id/deprecate')
  deprecate(@Param('id') id: string) {
    return this.lifecycleService.deprecate(id);
  }

  @Post('synthesize')
  synthesize(@Body() body: SynthesizeCandidateInput) {
    return this.synthesisService.synthesizeCandidate(body);
  }

  @Post('migrate-statuses')
  migrateStatuses() {
    return this.lifecycleService.migrateLegacyStatuses();
  }
}
