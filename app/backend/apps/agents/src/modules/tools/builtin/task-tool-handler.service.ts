import { Injectable, Logger } from '@nestjs/common';
import { WorkQueueService } from '../../work-queue/work-queue.service';

type WorkItemType = 'task' | 'requirement';
type TaskTargetStatus = 'in-progress' | 'bot-completed' | 'awaiting-review' | 'cancelled';

/**
 * 任务管理工具处理器（REQ-0173）：
 * 薄封装 work-queue 服务的 create/list/get + 状态流转，供管理 bot 经统一鉴权调用。
 * - create：创建任务/需求
 * - list：按项目/状态/类型/执行者/负责人过滤
 * - get：单条详情
 * - update-status：状态流转（bot 侧生命周期：in-progress / bot-completed / awaiting-review / cancelled）
 * 本次不含 assign（分配）/ review（验收）。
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
      assignee: parameters?.assignee,
      projectId: parameters?.projectId,
      priority: parameters?.priority,
      dueAt: parameters?.dueAt,
      tags: Array.isArray(parameters?.tags) ? parameters.tags.map(String) : undefined,
      skills: Array.isArray(parameters?.skills) ? parameters.skills.map(String) : undefined,
      executorId: parameters?.executorId,
      createdBy: agentId || '',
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
    return this.toSummary(item);
  }

  async updateStatus(parameters: any, agentId?: string): Promise<any> {
    const taskId = String(parameters?.taskId || '').trim();
    const status = String(parameters?.status || '').trim() as TaskTargetStatus;
    const reason = String(parameters?.reason || '').trim();
    if (!taskId) {
      throw new Error('task.update-status requires taskId');
    }

    const by = agentId || '';
    let item: any;
    switch (status) {
      case 'in-progress':
        item = await this.workQueueService.run(taskId, by);
        break;
      case 'bot-completed':
        item = await this.workQueueService.markBotCompleted(taskId, by);
        break;
      case 'awaiting-review':
        item = await this.workQueueService.submit(taskId, by);
        break;
      case 'cancelled':
        item = await this.workQueueService.cancel(taskId, by);
        break;
      default:
        throw new Error(`task.update-status unsupported status: ${status}`);
    }

    this.logger.log(`[task_update_status] taskId=${taskId} status=${status} by=${by || '(system)'}`);
    return this.toSummary(item);
  }

  private toSummary(item: any): Record<string, unknown> {
    const doc = item?.toObject ? item.toObject() : item;
    return {
      id: String(doc?.id || ''),
      type: doc?.type,
      title: doc?.title,
      description: doc?.description,
      status: doc?.status,
      isBlocked: doc?.isBlocked,
      resolution: doc?.resolution,
      executorId: doc?.executorId,
      assignee: doc?.assignee,
      projectId: doc?.projectId,
      parentId: doc?.parentId,
      priority: doc?.priority,
      dueAt: doc?.dueAt,
      tags: doc?.tags,
      skills: doc?.skills,
      createdAt: doc?.createdAt,
      updatedAt: doc?.updatedAt,
    };
  }
}
