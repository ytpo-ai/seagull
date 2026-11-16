import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, isValidObjectId } from 'mongoose';
import { randomUUID } from 'crypto';
import {
  WorkItem,
  WorkItemAction,
  WorkItemDocument,
  WorkItemResolution,
  WorkItemStatus,
  WorkItemType,
} from '../../schemas/work-item.schema';
import { ConnectorEvent, ConnectorEventDocument } from '../../schemas/connector-event.schema';
import {
  CreateWorkItemInput,
  ListWorkItemsFilter,
  WORK_ITEM_TRANSITIONS,
  canClaim,
  claimTargetStatus,
} from './contracts/work-item.types';

/**
 * 工作队列领域服务（WORK_QUEUE.MD）：一个队列、两种条目（requirement/task），
 * 领取(pull)为主 + 强制指派兜底 + 停滞超时重派；完成 = 验收人接受（D-028）。
 * 领取/验收用 findOneAndUpdate 条件更新防竞态（S4 双领/重复验收）。
 */
@Injectable()
export class WorkQueueService {
  private readonly logger = new Logger(WorkQueueService.name);

  constructor(
    @InjectModel(WorkItem.name) private readonly workItemModel: Model<WorkItemDocument>,
    @InjectModel(ConnectorEvent.name) private readonly connectorEventModel: Model<ConnectorEventDocument>,
  ) {}

  async create(input: CreateWorkItemInput): Promise<WorkItemDocument> {
    const now = new Date().toISOString();
    // 创建时指定了 owner → 直接分配执行中；否则 pending 等待领取
    const hasOwner = !!input.owner;
    const initialStatus: WorkItemStatus = hasOwner ? 'in-progress' : 'pending';
    const doc = await this.workItemModel.create({
      id: randomUUID(),
      type: input.type,
      title: input.title,
      description: input.description || '',
      status: initialStatus,
      owner: input.owner || null,
      parentId: input.parentId,
      planId: input.planId,
      acceptedBy: input.acceptedBy,
      projectId: input.projectId,
      wakeAt: input.wakeAt,
      wakeEvent: input.wakeEvent,
      history: [
        {
          from: input.createdBy || '',
          to: input.owner || '',
          action: hasOwner ? ('assigned' as WorkItemAction) : ('created' as WorkItemAction),
          at: now,
        },
      ],
    });
    return doc;
  }

  async get(id: string): Promise<WorkItemDocument> {
    const item = await this.findById(id);
    if (!item) {
      throw new NotFoundException(`Work item not found: ${id}`);
    }
    return item;
  }

  async list(filter: ListWorkItemsFilter = {}) {
    const query: Record<string, unknown> = {};
    if (filter.type) query.type = filter.type;
    if (filter.status) query.status = filter.status;
    if (filter.owner) query.owner = filter.owner;
    if (filter.projectId) query.projectId = filter.projectId;
    if (filter.parentId) query.parentId = filter.parentId;

    const page = Math.max(1, Number(filter.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(filter.pageSize) || 20));

    const [items, total] = await Promise.all([
      this.workItemModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .exec(),
      this.workItemModel.countDocuments(query).exec(),
    ]);

    return { items, total, page, pageSize };
  }

  /** 领取（pull 为主）：pending → planning（需求）/ in-progress（任务），原子条件更新防双领 */
  async claim(id: string, ctx: { owner: string; roleTier?: string }): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (!canClaim(item.type, ctx.roleTier)) {
      throw new ForbiddenException(`Role tier '${ctx.roleTier || 'unknown'}' cannot claim ${item.type}`);
    }
    const targetStatus = claimTargetStatus(item.type);
    return this.transition(item, targetStatus, 'claimed', ctx.owner, ctx.owner, { requireUnowned: true });
  }

  /** 强制指派兜底：人/HR 覆盖 owner（不管是否已领取） */
  async assign(id: string, owner: string, by = ''): Promise<WorkItemDocument> {
    const item = await this.get(id);
    const from = item.owner || '';
    const nextStatus = item.type === 'requirement' && item.status === 'pending' ? 'planning' : item.status;
    return this.transition(item, nextStatus, 'assigned', by, owner, { allowSameOwner: true });
  }

  /** 执行：把任务分配给执行 bot 并进入 in-progress（可覆盖原 owner 实现换 bot）。 */
  async run(id: string, owner: string): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (item.type !== 'task') {
      throw new ConflictException(`Only task can be run, got ${item.type}`);
    }
    const runnable: WorkItemStatus[] = ['pending', 'in-progress', 'blocked'];
    if (!runnable.includes(item.status)) {
      throw new ConflictException(`Task in status '${item.status}' cannot be run: ${item.id}`);
    }
    const now = new Date().toISOString();
    const updated = await this.workItemModel
      .findOneAndUpdate(
        { id: item.id, status: { $in: runnable } },
        {
          $set: { status: 'in-progress' as WorkItemStatus, owner },
          $push: { history: { from: item.owner || '', to: owner, action: 'assigned' as WorkItemAction, at: now } },
        },
        { new: true },
      )
      .exec();
    if (!updated) {
      throw new ConflictException(`Task status changed concurrently: ${item.id}`);
    }
    return updated;
  }

  /** 义务交接：换 owner */
  async handoff(id: string, from: string, to: string): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (from && item.owner && item.owner !== from) {
      throw new ConflictException(`Work item is owned by ${item.owner}, not ${from}`);
    }
    return this.transition(item, item.status, 'handoff', from, to, { allowSameOwner: true });
  }

  /** 规划完成：planning → planned */
  async plan(id: string, planId: string, by = ''): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (item.type !== 'requirement') {
      throw new ConflictException(`Only requirement can be planned, got ${item.type}`);
    }
    const updated = await this.transition(item, 'planned', 'planned', by, by);
    if (planId) {
      updated.planId = planId;
      await this.workItemModel.updateOne({ id }, { $set: { planId } }).exec();
    }
    return updated;
  }

  /** 提交验收：in-progress → awaiting-review */
  async submit(id: string, by = ''): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (item.type !== 'task') {
      throw new ConflictException(`Only task can be submitted, got ${item.type}`);
    }
    return this.transition(item, 'awaiting-review', 'submitted', by, by);
  }

  /** 验收通过：awaiting-review → done（resolution=accepted）；仅命名验收人可 accept */
  async accept(id: string, by: string): Promise<WorkItemDocument> {
    const item = await this.get(id);
    this.assertAcceptor(item, by);
    const accepted = await this.transition(item, 'done', 'accepted', by, by, {
      extraSet: { resolution: 'accepted' as WorkItemResolution },
    });
    await this.recomputeRequirementDone(item);
    return accepted;
  }

  /** 验收驳回：awaiting-review → done（resolution=rejected，完成）；仅命名验收人可 reject */
  async reject(id: string, by: string): Promise<WorkItemDocument> {
    const item = await this.get(id);
    this.assertAcceptor(item, by);
    return this.transition(item, 'done', 'rejected', by, by, {
      extraSet: { resolution: 'rejected' as WorkItemResolution },
    });
  }

  /** 需继续：awaiting-review → in-progress（打回执行，history action=continued） */
  async continue(id: string, by = ''): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (item.type !== 'task') {
      throw new ConflictException(`Only task can be continued, got ${item.type}`);
    }
    return this.transition(item, 'in-progress', 'continued', by, by);
  }

  async block(id: string, by = ''): Promise<WorkItemDocument> {
    const item = await this.get(id);
    return this.transition(item, 'blocked', 'blocked', by, by);
  }

  async unblock(id: string, by = ''): Promise<WorkItemDocument> {
    const item = await this.get(id);
    return this.transition(item, 'pending', 'unblocked', by, by);
  }

  /**
   * 停滞超时自动重派（S2）：扫描 planning / in-progress 且 updatedAt 超 TTL 的条目，
   * 回收 owner → 重新 pending。返回重派条数。
   */
  async sweepStalled(ttlMs = 30 * 60 * 1000): Promise<number> {
    const cutoff = new Date(Date.now() - ttlMs);
    const stalled = await this.workItemModel
      .find({ status: { $in: ['planning', 'in-progress'] }, updatedAt: { $lt: cutoff } })
      .exec();

    let reassigned = 0;
    for (const item of stalled) {
      const now = new Date().toISOString();
      const result = await this.workItemModel
        .findOneAndUpdate(
          { id: item.id, status: item.status, updatedAt: { $lt: cutoff } },
          {
            $set: { status: 'pending' as WorkItemStatus, owner: null },
            $push: {
              history: {
                from: item.owner || '',
                to: '',
                action: 'stalled-reassign' as WorkItemAction,
                at: now,
              },
            },
          },
          { new: true },
        )
        .exec();
      if (result) reassigned += 1;
    }
    return reassigned;
  }

  // ---- helpers ----

  private async findById(id: string): Promise<WorkItemDocument | null> {
    const lookup = isValidObjectId(id) ? { $or: [{ _id: id }, { id }] } : { id };
    return this.workItemModel.findOne(lookup).exec();
  }

  private assertAcceptor(item: WorkItemDocument, by: string): void {
    if (item.acceptedBy && by && item.acceptedBy !== by) {
      throw new ForbiddenException(`Only acceptor '${item.acceptedBy}' can accept/reject`);
    }
  }

  /**
   * 状态迁移：校验合法迁移 + 原子条件更新（防竞态）。
   * - requireUnowned：领取要求当前无主（防双领）。
   */
  private async transition(
    item: WorkItemDocument,
    to: WorkItemStatus,
    action: WorkItemAction,
    from: string,
    toOwner: string,
    opts: { requireUnowned?: boolean; allowSameOwner?: boolean; extraSet?: Record<string, unknown> } = {},
  ): Promise<WorkItemDocument> {
    if (!WORK_ITEM_TRANSITIONS[item.status].includes(to)) {
      throw new ConflictException(`Invalid transition: ${item.type} ${item.status} -> ${to}`);
    }

    const now = new Date().toISOString();
    const guard: Record<string, unknown> = { id: item.id, status: item.status };
    if (opts.requireUnowned) {
      guard.$or = [{ owner: null }, { owner: { $exists: false } }];
    }

    const updated = await this.workItemModel
      .findOneAndUpdate(
        guard,
        {
          $set: { status: to, owner: toOwner || null, ...(opts.extraSet || {}) },
          $push: { history: { from: from || '', to: toOwner || '', action, at: now } },
        },
        { new: true },
      )
      .exec();

    if (!updated) {
      throw new ConflictException(
        opts.requireUnowned
          ? `Work item already claimed or status changed: ${item.id}`
          : `Work item status changed: ${item.id}`,
      );
    }
    return updated;
  }

  /** 需求终态：全部子任务 done → requirement done（ENUMS_AND_STATES.md §12） */
  private async recomputeRequirementDone(task: WorkItemDocument): Promise<void> {
    if (task.type !== 'task' || !task.parentId) return;
    const remaining = await this.workItemModel
      .countDocuments({ parentId: task.parentId, type: 'task', status: { $ne: 'done' } })
      .exec();
    if (remaining === 0) {
      await this.workItemModel
        .updateOne(
          { id: task.parentId, type: 'requirement', status: 'planned' },
          { $set: { status: 'done' as WorkItemStatus } },
        )
        .exec();
      this.logger.log(`Requirement ${task.parentId} marked done (all tasks done)`);
    }
  }

  /** 供 connectors（REQ-006）复用的查询：按 owner/项目拉取可领条目 */
  async listClaimable(filter: {
    type?: WorkItemType;
    projectId?: string;
    roleTier?: string;
  }): Promise<WorkItemDocument[]> {
    const query: Record<string, unknown> = { status: 'pending' };
    if (filter.type) query.type = filter.type;
    if (filter.projectId) query.projectId = filter.projectId;
    const items = await this.workItemModel.find(query).sort({ createdAt: 1 }).limit(50).exec();
    return items.filter((item) => canClaim(item.type, filter.roleTier));
  }

  /**
   * 供 ConnectorGateway 反向推送任务用：返回归属该员工的活跃工作队列条目。
   * - owner ∈ owners（员工认领 bot / 专属助理 bot）
   * - 或 未分配执行者（owner 为空）且负责人为该员工（acceptedBy）
   * 归属任一 owner 或该员工的条目均返回；owner 已指派给其他 bot/员工的不返回。
   */
  async listForEmployee(
    owners: string[],
    employeeId: string,
    statuses: WorkItemStatus[] = [
      'pending', 'planning', 'planned', 'in-progress', 'awaiting-review', 'blocked', 'done',
    ],
  ): Promise<WorkItemDocument[]> {
    const or: Array<Record<string, unknown>> = [];
    if (owners.length > 0) {
      or.push({ owner: { $in: owners } });
    }
    if (employeeId) {
      or.push({ owner: { $in: [null, ''] }, acceptedBy: employeeId });
    }
    if (or.length === 0) return [];
    return this.workItemModel
      .find({ status: { $in: statuses }, $or: or })
      .sort({ createdAt: -1 })
      .limit(100)
      .exec();
  }

  /**
   * 任务关联的 agent 工具回传事件（REQ-002）：按 taskId 查询 connector 事件，时间升序。
   * 供任务详情展示 tool.call/tool.result/run.complete 等执行轨迹。
   */
  async listTaskEvents(taskId: string): Promise<Array<Record<string, unknown>>> {
    if (!taskId) return [];
    const docs = await this.connectorEventModel
      .find({ taskId })
      .sort({ timestamp: 1, createdAt: 1 })
      .limit(500)
      .lean()
      .exec();
    return docs.map((e) => ({
      eventId: e.eventId,
      sessionId: e.sessionId,
      agentId: e.agentId,
      type: e.type,
      timestamp: e.timestamp,
      payload: e.payload || {},
    }));
  }
}
