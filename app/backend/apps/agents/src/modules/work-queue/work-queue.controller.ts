import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { WorkQueueService } from './work-queue.service';
import type { WorkItemType, WorkItemStatus } from '../../schemas/work-item.schema';
import type { CreateWorkItemInput, UpdateWorkItemInput } from './contracts/work-item.types';

/**
 * 工作队列管理端点（面向团队，D-029）。鉴权/项目成员校验由网关 + 全局守卫承担（与 skills 一致），
 * executorId/by/roleTier 由请求体携带（前端传当前用户/agent 上下文）。
 */
@Controller('work-queue')
export class WorkQueueController {
  constructor(private readonly workQueueService: WorkQueueService) {}

  @Get()
  list(
    @Query('type') type?: WorkItemType,
    @Query('status') status?: WorkItemStatus,
    @Query('executorId') executorId?: string,
    @Query('assignee') assignee?: string,
    @Query('projectId') projectId?: string,
    @Query('parentId') parentId?: string,
    @Query('unassigned') unassigned?: string,
    @Query('search') search?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortDir') sortDir?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.workQueueService.list({
      type,
      status,
      executorId,
      assignee,
      projectId,
      parentId,
      unassigned: unassigned === undefined ? undefined : unassigned === 'true',
      search,
      sortBy,
      sortDir,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.workQueueService.get(id);
  }

  @Get(':id/events')
  events(@Param('id') id: string) {
    return this.workQueueService.listTaskEvents(id);
  }

  /** 返回任务关联的 skill 详情列表（id + name + slug + content），用于 Rock 拉取注入。 */
  @Get(':id/skills')
  taskSkills(@Param('id') id: string) {
    return this.workQueueService.getTaskSkills(id);
  }

  /** 返回任务的执行会话列表（connector_session，scenario=task-execution）。 */
  @Get(':id/sessions')
  sessions(@Param('id') id: string) {
    return this.workQueueService.listTaskSessions(id);
  }

  @Post()
  create(@Body() body: CreateWorkItemInput) {
    return this.workQueueService.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: UpdateWorkItemInput) {
    return this.workQueueService.update(id, body);
  }

  @Post(':id/claim')
  claim(@Param('id') id: string, @Body() body: { executorId: string; roleTier?: string }) {
    return this.workQueueService.claim(id, { executorId: body.executorId, roleTier: body.roleTier });
  }

  @Post(':id/assign')
  assign(@Param('id') id: string, @Body() body: { executorId: string; by?: string }) {
    return this.workQueueService.assign(id, body.executorId, body.by || '');
  }

  @Post(':id/run')
  run(@Param('id') id: string, @Body() body: { executorId: string }) {
    return this.workQueueService.run(id, body.executorId);
  }

  @Post(':id/handoff')
  handoff(@Param('id') id: string, @Body() body: { from: string; to: string }) {
    return this.workQueueService.handoff(id, body.from, body.to);
  }

  @Post(':id/submit')
  submit(@Param('id') id: string, @Body() body: { by?: string }) {
    return this.workQueueService.submit(id, body.by || '');
  }

  @Post(':id/accept')
  accept(@Param('id') id: string, @Body() body: { by: string; reason?: string }) {
    return this.workQueueService.accept(id, body.by, body.reason || '');
  }

  @Post(':id/reject')
  reject(@Param('id') id: string, @Body() body: { by: string; reason?: string }) {
    return this.workQueueService.reject(id, body.by, body.reason || '');
  }

  @Post(':id/continue')
  continue(@Param('id') id: string, @Body() body: { by?: string; reason?: string }) {
    return this.workQueueService.continue(id, body.by || '', body.reason || '');
  }

  @Post(':id/block')
  block(@Param('id') id: string, @Body() body: { by?: string; reason?: string }) {
    return this.workQueueService.block(id, body.by || '', body.reason || '');
  }

  @Post(':id/unblock')
  unblock(@Param('id') id: string, @Body() body: { by?: string }) {
    return this.workQueueService.unblock(id, body.by || '');
  }

  @Post(':id/cancel')
  cancel(@Param('id') id: string, @Body() body: { by?: string }) {
    return this.workQueueService.cancel(id, body.by || '');
  }

  @Post('sweep/stalled')
  sweepStalled(@Body() body: { ttlMs?: number }) {
    return this.workQueueService.sweepStalled(body.ttlMs);
  }
}
