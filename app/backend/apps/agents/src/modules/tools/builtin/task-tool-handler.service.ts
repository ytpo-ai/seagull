import { Injectable, Logger } from '@nestjs/common';
import { WorkQueueService } from '../../work-queue/work-queue.service';
import type { WorkItemAudit } from '../../work-queue/contracts/work-item.types';

type WorkItemType = 'task' | 'requirement';
type TaskTargetStatus = 'in-progress' | 'bot-completed' | 'awaiting-review' | 'cancelled';
type TaskUpdateMode = 'edit' | 'assign' | 'preassign' | 'transition' | 'reprocess';

const TASK_TARGET_STATUSES: readonly TaskTargetStatus[] = [
  'in-progress',
  'bot-completed',
  'awaiting-review',
  'cancelled',
];

const TASK_UPDATE_MODES: readonly TaskUpdateMode[] = ['edit', 'assign', 'preassign', 'transition', 'reprocess'];

/**
 * 任务管理工具处理器（REQ-0173 / REQ-0198）：
 * 薄封装 work-queue 服务的 create/list/get/update，供管理 bot 经统一鉴权调用。
 * - create：创建任务/需求
 * - list：按项目/状态/类型/执行者/负责人过滤
 * - get：单条详情
 * - update：按 mode 区分操作类型（REQ-0260）：
 *   - edit（默认 legacy）：元信息编辑 + 可选状态流转
 *   - assign：指派执行 bot 并进入 in-progress（executorId 一等参数，硬约束由 work-queue 兜底）
 *   - preassign：预分配执行 bot 并保持当前状态（pending），不进入 in-progress（executorId 必填）
 *   - transition：状态流转（in-progress / bot-completed / awaiting-review / cancelled）
 *   - reprocess：打回重做（bot-completed → in-progress，保留原执行 bot）
 */
@Injectable()
export class TaskToolHandler {
  private readonly logger = new Logger(TaskToolHandler.name);

  constructor(private readonly workQueueService: WorkQueueService) {}

  async create(parameters: any, agentId?: string): Promise<any> {
    const type: WorkItemType = parameters?.type === 'requirement' ? 'requirement' : 'task';
    const title = String(parameters?.title || '').trim();
    if (!title) {
      throw new Error('task.create requires title');
    }
    const item = await this.workQueueService.create({
      type,
      title,
      description: String(parameters?.description || ''),
      parentId: parameters?.parentId,
      planId: parameters?.planId,
      groupSlug: parameters?.groupSlug,
      assignee: parameters?.assignee,
      projectId: parameters?.projectId,
      priority: parameters?.priority,
      dueAt: parameters?.dueAt,
      tags: Array.isArray(parameters?.tags) ? parameters.tags.map(String) : undefined,
      skills: Array.isArray(parameters?.skills) ? parameters.skills.map(String) : undefined,
      executorId: parameters?.executorId,
      createdBy: agentId || '',
      audit: this.botAudit(agentId),
    });
    return this.toSummary(item);
  }

  async list(parameters: any): Promise<any> {
    const status = parameters?.status ? String(parameters.status) : undefined;
    const type = parameters?.type === 'requirement' || parameters?.type === 'task' ? parameters.type : undefined;
    const result = await this.workQueueService.list({
      type,
      status: status as any,
      projectId: parameters?.projectId,
      executorId: parameters?.executorId,
      assignee: parameters?.assignee,
      search: parameters?.search,
      page: Number(parameters?.page) || undefined,
      pageSize: Number(parameters?.pageSize) || undefined,
    });
    return {
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
      items: result.items.map((item) => this.toSummary(item)),
    };
  }

  async get(parameters: any): Promise<any> {
    const taskId = String(parameters?.taskId || '').trim();
    if (!taskId) {
      throw new Error('task.get requires taskId');
    }
    const item = await this.workQueueService.get(taskId);
    const doc: any = (item as any)?.toObject ? (item as any).toObject() : item;
    const history = Array.isArray(doc?.history) ? doc.history : [];
    // 完结证明：最近一条 bot-completed 流转的 note（REQ-0261 核验依据）。
    const completionNote = [...history]
      .reverse()
      .find((entry: any) => entry?.action === 'bot-completed' && String(entry?.note || '').trim().length > 0)?.note ?? '';
    let events: Array<Record<string, unknown>> | undefined;
    if (parameters?.includeEvents === true) {
      events = await this.workQueueService.listTaskEvents(taskId);
    }
    return {
      ...this.toSummary(item),
      history,
      ...(completionNote ? { completionNote } : {}),
      ...(events === undefined ? {} : { events }),
    };
  }

  /**
   * 更新任务：按 mode 区分操作类型（REQ-0260），缺省兼容旧行为（元信息 + 可选状态流转）。
   * - mode=edit：仅元信息编辑（不接受 status）
   * - mode=assign：executorId 必填，走 work-queue.run（硬约束兜底）
   * - mode=preassign：executorId 必填，走 work-queue.assign（保持 pending，只写 executorId）
   * - mode=transition：status 必填，走状态流转
   * - mode=reprocess：note 必填，走 work-queue.reprocess（bot-completed → in-progress 保留原 bot）
   */
  async update(parameters: any, agentId?: string): Promise<any> {
    const taskId = String(parameters?.taskId || '').trim();
    if (!taskId) {
      throw new Error('task.update requires taskId');
    }

    const rawMode = String(parameters?.mode || '').trim();
    if (rawMode && !(TASK_UPDATE_MODES as readonly string[]).includes(rawMode)) {
      throw new Error(`task.update unsupported mode: ${rawMode}`);
    }
    const mode = rawMode as TaskUpdateMode | '';

    const status = String(parameters?.status || '').trim();
    if (status && !(TASK_TARGET_STATUSES as readonly string[]).includes(status)) {
      throw new Error(`task.update unsupported status: ${status}`);
    }

    // 流转备注：优先 note，兼容旧 reason（REQ-0256 归一为 note）。
    const note = String(parameters?.note ?? parameters?.reason ?? '').trim();
    const executorId = String(parameters?.executorId || '').trim();
    // bot-completed 强制 note 非空：备注 = 任务完结证明。
    if (status === 'bot-completed' && !note) {
      throw new Error('task.update bot-completed requires non-empty note (完结证明)');
    }

    const current = await this.workQueueService.get(taskId);
    const by = agentId || '';
    const audit: WorkItemAudit = this.botAudit(agentId);

    if (mode === 'assign') {
      if (!executorId) {
        throw new Error('task.update mode=assign requires executorId');
      }
      await this.workQueueService.run(taskId, executorId, audit);
      this.logger.log(`[task_update] taskId=${taskId} mode=assign executorId=${executorId} by=${by || '(system)'}`);
      return this.toSummary(await this.workQueueService.get(taskId));
    }

    if (mode === 'preassign') {
      if (!executorId) {
        throw new Error('task.update mode=preassign requires executorId');
      }
      await this.workQueueService.assign(taskId, executorId, by, audit);
      this.logger.log(`[task_update] taskId=${taskId} mode=preassign executorId=${executorId} by=${by || '(system)'}`);
      return this.toSummary(await this.workQueueService.get(taskId));
    }

    if (mode === 'reprocess') {
      if (!note) {
        throw new Error('task.update mode=reprocess requires non-empty note (打回原因)');
      }
      await this.workQueueService.reprocess(taskId, by, note, audit);
      this.logger.log(`[task_update] taskId=${taskId} mode=reprocess by=${by || '(system)'}`);
      return this.toSummary(await this.workQueueService.get(taskId));
    }

    if (mode === 'edit' && status) {
      throw new Error('task.update mode=edit does not accept status; use mode=transition');
    }

    const metadataKeys = ['title', 'description', 'projectId', 'assignee', 'groupSlug', 'priority', 'dueAt', 'tags', 'skills'];
    const hasMetadataUpdate = metadataKeys.some((key) =>
      Object.prototype.hasOwnProperty.call(parameters || {}, key),
    );

    if (mode === 'transition') {
      if (!status) {
        throw new Error('task.update mode=transition requires status');
      }
      await this.applyStatusTransition(taskId, status as TaskTargetStatus, by, note, audit, executorId || undefined);
      this.logger.log(`[task_update] taskId=${taskId} mode=transition status=${status} by=${by || '(system)'}`);
      return this.toSummary(await this.workQueueService.get(taskId));
    }

    if (hasMetadataUpdate) {
      const doc: any = (current as any)?.toObject ? (current as any).toObject() : current;
      const pick = <T>(key: string, fallback: T): T =>
        Object.prototype.hasOwnProperty.call(parameters || {}, key)
          ? ((parameters as any)[key] as T)
          : fallback;
      const nextTitle = String(pick('title', doc?.title || '') ?? '').trim();
      if (!nextTitle) {
        throw new Error('task.update requires non-empty title');
      }
      await this.workQueueService.update(taskId, {
        title: nextTitle,
        description: String(pick('description', doc?.description || '') ?? ''),
        projectId: pick<string | null>('projectId', doc?.projectId ?? null),
        assignee: pick<string | null>('assignee', doc?.assignee ?? null),
        groupSlug: pick<string | null>('groupSlug', doc?.groupSlug ?? null),
        priority: pick<string | null>('priority', doc?.priority ?? null),
        dueAt: pick<string | null>('dueAt', doc?.dueAt ?? null),
        tags: pick<string[]>('tags', Array.isArray(doc?.tags) ? doc.tags : []),
        skills: pick<string[]>('skills', Array.isArray(doc?.skills) ? doc.skills : []),
      });
    }

    if (status) {
      await this.applyStatusTransition(taskId, status as TaskTargetStatus, by, note, audit, executorId || undefined);
    }

    this.logger.log(
      `[task_update] taskId=${taskId} mode=${mode || '(legacy)'} status=${status || '(unchanged)'} metadata=${hasMetadataUpdate ? 'yes' : 'no'} by=${by || '(system)'}`,
    );
    const latest = await this.workQueueService.get(taskId);
    return this.toSummary(latest);
  }

  /** 状态流转：复用 work-queue 的既有动作，保证状态机约束不被绕过；携带 bot-mcp 审计与备注。 */
  private async applyStatusTransition(
    taskId: string,
    status: TaskTargetStatus,
    by: string,
    note: string,
    audit: WorkItemAudit,
    executorId?: string,
  ): Promise<void> {
    switch (status) {
      case 'in-progress':
        await this.workQueueService.run(taskId, executorId || by, audit);
        return;
      case 'bot-completed':
        await this.workQueueService.markBotCompleted(taskId, by, note, audit);
        return;
      case 'awaiting-review':
        await this.workQueueService.submit(taskId, by, audit);
        return;
      case 'cancelled':
        await this.workQueueService.cancel(taskId, by, audit);
        return;
      default:
        throw new Error(`task.update unsupported status: ${status}`);
    }
  }

  /** bot 经 MCP 调用：审计记 bot-mcp + bot ID。 */
  private botAudit(agentId?: string): WorkItemAudit {
    return { source: 'bot-mcp', actorType: 'bot', actorId: agentId || '' };
  }

  private toSummary(item: any): Record<string, unknown> {
    const doc = item?.toObject ? item.toObject() : item;
    return {
      id: String(doc?.id || ''),
      type: doc?.type,
      number: doc?.number,
      title: doc?.title,
      description: doc?.description,
      status: doc?.status,
      isBlocked: doc?.isBlocked,
      resolution: doc?.resolution,
      executorId: doc?.executorId,
      assignee: doc?.assignee,
      projectId: doc?.projectId,
      parentId: doc?.parentId,
      planId: doc?.planId,
      groupSlug: doc?.groupSlug,
      priority: doc?.priority,
      dueAt: doc?.dueAt,
      tags: doc?.tags,
      skills: doc?.skills,
      createdAt: doc?.createdAt,
      updatedAt: doc?.updatedAt,
    };
  }
}
