import {
  BadRequestException,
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
import { InnerMessage, InnerMessageDocument } from '../../schemas/inner-message.schema';
import { Skill, SkillDocument } from '../../schemas/agent-skill.schema';
import { SeatClaim, SeatClaimDocument } from '../../schemas/seat-claim.schema';
import { ConnectorSession, ConnectorSessionDocument } from '../../schemas/connector-session.schema';
import { Agent, AgentDocument } from '@agent/schemas/agent.schema';
import { InternalApiClient } from '../tools/internal-api-client.service';
import {
  CreateWorkItemInput,
  ListWorkItemsFilter,
  UpdateWorkItemInput,
  WORK_ITEM_TRANSITIONS,
  canClaim,
  claimTargetStatus,
  WorkItemAudit,
} from './contracts/work-item.types';

/** sweepStalled 自动重派上限（REQ-0275）：重试 1 次后仍停滞则阻塞等人工。 */
const MAX_STALL_RETRIES = 1;

/** 可编辑元信息的状态（REQ-0277）：bot-completed 及之后状态禁止编辑。 */
export const EDITABLE_STATUSES: WorkItemStatus[] = ['pending', 'in-progress'];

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
    @InjectModel(InnerMessage.name) private readonly innerMessageModel: Model<InnerMessageDocument>,
    @InjectModel(Skill.name) private readonly skillModel: Model<SkillDocument>,
    private readonly internalApiClient: InternalApiClient,
    @InjectModel(SeatClaim.name) private readonly seatClaimModel: Model<SeatClaimDocument>,
    @InjectModel(ConnectorSession.name) private readonly connectorSessionModel: Model<ConnectorSessionDocument>,
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
  ) {}

  async create(input: CreateWorkItemInput): Promise<WorkItemDocument> {
    const now = new Date().toISOString();
    // 需求不参与执行分配：忽略执行者；任务指定执行者 = 预分配（D2），初始态恒为 pending（待执行）
    const isTask = input.type === 'task';
    // 任务必须归属项目（任务池/看板按员工可见项目下发，无项目任务会变成不可见的孤儿条目）。
    if (isTask && !String(input.projectId || '').trim()) {
      throw new BadRequestException('task requires a projectId');
    }
    const executorId = isTask ? input.executorId || null : null;
    const hasExecutor = isTask && !!input.executorId;
    // REQ-0255：任务自动生成人类可读编号（requirement 不编号），并发取号 + 项目 slug 拼接。
    const number = isTask ? await this.assignTaskNumber(String(input.projectId)) : undefined;
    const audit: WorkItemAudit = input.audit ?? {
      source: 'human-api',
      actorType: 'human',
      actorId: input.createdBy || '',
    };
    const doc = await this.workItemModel.create({
      id: randomUUID(),
      type: input.type,
      ...(number ? { number } : {}),
      title: input.title,
      description: input.description || '',
      status: 'pending' as WorkItemStatus,
      executorId,
      parentId: input.parentId,
      planId: input.planId,
      groupSlug: input.groupSlug,
      assignee: input.assignee,
      projectId: input.projectId,
      priority: input.priority,
      dueAt: input.dueAt,
      tags: input.tags || [],
      skills: input.skills || [],
      wakeAt: input.wakeAt,
      wakeEvent: input.wakeEvent,
      history: [
        {
          action: hasExecutor ? ('assigned' as WorkItemAction) : ('created' as WorkItemAction),
          at: now,
          source: audit.source,
          actorType: audit.actorType,
          actorId: audit.actorId || '',
          note: '',
          status: 'pending' as WorkItemStatus,
        },
      ],
    });
    if (doc.executorId) await this.notifyExecutor(doc, 'task.assigned');
    return doc;
  }

  async get(id: string): Promise<WorkItemDocument> {
    const item = await this.findById(id);
    if (!item) {
      throw new NotFoundException(`Work item not found: ${id}`);
    }
    return item;
  }

  /** 返回任务关联的 skill 详情列表（id + name + slug + content），供 Rock 拉取。 */
  async getTaskSkills(id: string): Promise<Array<{
    id: string; name: string; slug: string; description: string; content?: string;
  }>> {
    const item = await this.findById(id);
    if (!item) {
      throw new NotFoundException(`Work item not found: ${id}`);
    }
    const skillIds = Array.isArray(item.skills) ? item.skills.filter((s: unknown) => typeof s === 'string') : [];
    if (skillIds.length === 0) return [];

    const skills = await this.skillModel
      .find({ id: { $in: skillIds }, status: 'active' })
      .select({ id: 1, name: 1, slug: 1, description: 1, content: 1 })
      .lean()
      .exec();

    return skills.map((s) => ({
      id: String(s.id),
      name: String(s.name || ''),
      slug: String(s.slug || ''),
      description: String(s.description || ''),
      ...(s.content ? { content: String(s.content) } : {}),
    }));
  }

  /** 批量解析 skill id → name（供 Rock 任务面板展示技能名，未命中回退为 id）。 */
  async resolveSkillNames(skillIds: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(skillIds.filter((id): id is string => typeof id === 'string' && id.length > 0))];
    const names = new Map<string, string>(unique.map((id) => [id, id]));
    if (unique.length === 0) return names;

    const skills = await this.skillModel
      .find({ id: { $in: unique } })
      .select({ id: 1, name: 1 })
      .lean()
      .exec();

    for (const skill of skills) {
      names.set(String(skill.id), String(skill.name || skill.id));
    }
    return names;
  }

  /**
   * 编辑条目元信息（REQ-007）：标题/描述/项目/负责人，不改变状态与执行者。
   * REQ-0277：仅 pending / in-progress 可编辑，bot-completed 及之后状态返回 409。
   */
  async update(id: string, input: UpdateWorkItemInput): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (!EDITABLE_STATUSES.includes(item.status)) {
      throw new ConflictException(`Task in status '${item.status}' cannot be edited`);
    }
    const title = (input.title || '').trim();
    if (!title) {
      throw new BadRequestException('title is required');
    }
    const $set: Record<string, unknown> = {
      title,
      description: input.description || '',
      projectId: input.projectId || null,
      assignee: input.assignee || null,
      groupSlug: input.groupSlug || null,
      priority: input.priority || null,
      dueAt: input.dueAt || null,
      tags: input.tags || [],
    };
    if (input.skills !== undefined) {
      $set.skills = input.skills || [];
    }
    const updated = await this.workItemModel
      .findOneAndUpdate(
        { id },
        { $set },
        { new: true },
      )
      .exec();
    if (!updated) {
      throw new NotFoundException(`Work item not found: ${id}`);
    }
    return updated;
  }

  async list(filter: ListWorkItemsFilter = {}) {
    const query: Record<string, unknown> = {};
    if (filter.type) query.type = filter.type;
    if (filter.status) query.status = filter.status;
    else query.status = { $ne: 'cancelled' as WorkItemStatus };
    if (filter.executorId) query.executorId = filter.executorId;
    if (filter.assignee) query.assignee = filter.assignee;
    if (filter.projectId) query.projectId = filter.projectId;
    if (filter.parentId) query.parentId = filter.parentId;
    if (filter.unassigned === true) {
      Object.assign(query, { type: 'task', assignee: { $in: [null, ''] }, executorId: { $in: [null, ''] } });
    } else if (filter.unassigned === false) {
      query.$nor = [{ type: 'task', assignee: { $in: [null, ''] }, executorId: { $in: [null, ''] } }];
    }
    if (filter.search) query.title = { $regex: filter.search, $options: 'i' };

    const page = Math.max(1, Number(filter.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(filter.pageSize) || 20));
    const sortField = filter.sortBy === 'updatedAt' ? 'updatedAt' : 'createdAt';
    const sortDir = filter.sortDir === 'asc' ? 1 : -1;

    const [items, total] = await Promise.all([
      this.workItemModel
        .find(query)
        .sort({ [sortField]: sortDir })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .exec(),
      this.workItemModel.countDocuments(query).exec(),
    ]);

    return { items, total, page, pageSize };
  }

  /** 领取（pull，仅 agent 侧，需 roleTier）：pending → in-progress，原子条件更新防双领；人/HR 用 assign */
  async claim(
    id: string,
    ctx: { executorId: string; roleTier?: string },
    audit?: WorkItemAudit,
  ): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (!canClaim(item.type, ctx.roleTier)) {
      throw new ForbiddenException(`Role tier '${ctx.roleTier || 'unknown'}' cannot claim ${item.type}`);
    }
    const targetStatus = claimTargetStatus();
    return this.transition(item, targetStatus, 'claimed', ctx.executorId, ctx.executorId, { requireUnowned: true, audit });
  }

  /** 强制指派兜底：人/HR 覆盖执行者（不管是否已领取） */
  async assign(id: string, executorId: string, by = '', audit?: WorkItemAudit): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (item.type === 'task') {
      await this.assertAssignable(item, executorId);
    }
    const updated = await this.transition(item, item.status, 'assigned', by, executorId, { allowSameOwner: true, audit });
    await this.notifyExecutor(updated, 'task.assigned');
    return updated;
  }

  /**
   * 执行：把任务分配给执行 bot 并进入 in-progress（可覆盖原执行者实现换 bot）。
   * 硬约束兜底（REQ-0260）：执行 bot 已认领 + active + 项目归属匹配 + 活跃任务会话 ≤3 + 同 group 串行。
   */
  async run(id: string, executorId: string, audit?: WorkItemAudit): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (item.type !== 'task') {
      throw new ConflictException(`Only task can be run, got ${item.type}`);
    }
    const runnable: WorkItemStatus[] = ['pending', 'in-progress', 'bot-completed'];
    if (!runnable.includes(item.status)) {
      throw new ConflictException(`Task in status '${item.status}' cannot be run: ${item.id}`);
    }
    await this.assertAssignable(item, executorId);
    const now = new Date().toISOString();
    // REQ-0280：进入执行中归因到执行 bot（executorId），默认 audit 不再落空 human。
    const a: WorkItemAudit = audit ?? { source: 'system', actorType: 'bot', actorId: executorId };
    const updated = await this.workItemModel
      .findOneAndUpdate(
        { id: item.id, status: { $in: runnable } },
        {
          $set: { status: 'in-progress' as WorkItemStatus, executorId },
          $push: {
            history: {
              action: 'run' as WorkItemAction,
              at: now,
              source: a.source,
              actorType: 'bot' as const,
              actorId: executorId,
              note: '',
              status: 'in-progress' as WorkItemStatus,
            },
          },
        },
        { new: true },
      )
      .exec();
    if (!updated) {
      throw new ConflictException(`Task status changed concurrently: ${item.id}`);
    }
    await this.notifyExecutor(updated, 'task.run');
    return updated;
  }

  /** 义务交接：换执行者 */
  async handoff(id: string, from: string, to: string, audit?: WorkItemAudit): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (from && item.executorId && item.executorId !== from) {
      throw new ConflictException(`Work item is owned by ${item.executorId}, not ${from}`);
    }
    return this.transition(item, item.status, 'handoff', from, to, { allowSameOwner: true, audit });
  }

  /**
   * 提交验收：bot-completed → awaiting-review（严格：先 bot 完成再提交，in-progress 直接提交被状态机拒绝）。
   * 提交不是归属转移：执行者保持执行该任务的 bot，提交人只记入 history。
   */
  async submit(id: string, by = '', audit?: WorkItemAudit): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (item.type !== 'task') {
      throw new ConflictException(`Only task can be submitted, got ${item.type}`);
    }
    return this.transition(item, 'awaiting-review', 'submitted', by, item.executorId || by, {
      keepExecutor: true,
      audit,
    });
  }

  /**
   * bot 执行完成（REQ-0256：只认执行 bot 经 task.update 自报，不再由 run.complete 自动流转）：
   * in-progress → bot-completed；note = 任务完结证明；幂等（非 in-progress 不流转，重复上报不回退）。
   */
  async markBotCompleted(id: string, by = '', note = '', audit?: WorkItemAudit): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (item.type !== 'task') {
      throw new ConflictException(`Only task can be bot-completed, got ${item.type}`);
    }
    if (item.status !== 'in-progress') {
      // 幂等：已 submit/accept/blocked 等不再回退
      return item;
    }
    return this.transition(item, 'bot-completed', 'bot-completed', item.executorId || by || '', item.executorId || '', {
      note,
      audit,
    });
  }

  /**
   * 验收通过：awaiting-review → done（resolution=accepted）；仅命名验收人可 accept；可携带验收备注。
   * 验收不转移归属：执行者保持执行该任务的 bot，验收人记入 history。
   */
  async accept(id: string, by: string, reason = '', audit?: WorkItemAudit): Promise<WorkItemDocument> {
    const item = await this.get(id);
    this.assertAssignee(item, by);
    const accepted = await this.transition(item, 'done', 'accepted', by, item.executorId || by, {
      extraSet: { resolution: 'accepted' as WorkItemResolution },
      reason: reason || undefined,
      keepExecutor: true,
      audit,
    });
    await this.recomputeRequirementDone(item);
    return accepted;
  }

  /** 验收驳回：awaiting-review → done（resolution=rejected，完成）；仅命名验收人可 reject；不转移归属 */
  async reject(id: string, by: string, reason = '', audit?: WorkItemAudit): Promise<WorkItemDocument> {
    const item = await this.get(id);
    this.assertAssignee(item, by);
    return this.transition(item, 'done', 'rejected', by, item.executorId || by, {
      extraSet: { resolution: 'rejected' as WorkItemResolution },
      reason: reason || undefined,
      keepExecutor: true,
      audit,
    });
  }

  /**
   * 需继续：awaiting-review → in-progress（打回执行，history action=continued）；可携带打回备注。
   * 打回不转移归属：执行者保持原 bot，继续由该 bot 重跑。
   */
  async continue(id: string, by = '', reason = '', audit?: WorkItemAudit): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (item.type !== 'task') {
      throw new ConflictException(`Only task can be continued, got ${item.type}`);
    }
    return this.transition(item, 'in-progress', 'continued', by, item.executorId || by, {
      reason: reason || undefined,
      keepExecutor: true,
      audit,
    });
  }

  /**
   * 打回重做（REQ-0260）：bot-completed → in-progress，保留原执行 bot（不转移归属）；
   * note = 打回原因（写入 history）。用于专属助理核验 bot 完工并判定未真完成时。
   */
  async reprocess(id: string, by = '', note = '', audit?: WorkItemAudit): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (item.type !== 'task') {
      throw new ConflictException(`Only task can be reprocessed, got ${item.type}`);
    }
    if (item.status !== 'bot-completed') {
      throw new ConflictException(`Only bot-completed task can be reprocessed, got '${item.status}': ${item.id}`);
    }
    const updated = await this.transition(item, 'in-progress', 'continued', by, item.executorId || by, {
      keepExecutor: true,
      note,
      ...(note ? { reason: note } : {}),
      audit,
    });
    await this.notifyExecutor(updated, 'task.run');
    return updated;
  }

  /** 阻塞（方案 A）：只翻转 isBlocked 标志，status 保留进度（卡片原地标红）；幂等：已阻塞不重复 */
  async block(id: string, by = '', reason = '', audit?: WorkItemAudit): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (item.isBlocked) return item;
    const now = new Date().toISOString();
    const a: WorkItemAudit = audit ?? { source: 'human-api', actorType: 'human', actorId: by || '' };
    const updated = await this.workItemModel
      .findOneAndUpdate(
        { id: item.id, isBlocked: { $ne: true } },
        {
          $set: { isBlocked: true, blockReason: reason || '' },
          $push: {
            history: {
              action: 'blocked' as WorkItemAction,
              at: now,
              source: a.source,
              actorType: a.actorType,
              actorId: a.actorId || '',
              note: reason || '',
              ...(reason ? { reason } : {}),
              status: item.status,
            },
          },
        },
        { new: true },
      )
      .exec();
    if (!updated) {
      throw new ConflictException(`Work item already blocked: ${item.id}`);
    }
    return updated;
  }

  /** 解除阻塞（方案 A）：只翻转 isBlocked 标志，status 不变；幂等：未阻塞不重复 */
  async unblock(id: string, by = '', audit?: WorkItemAudit): Promise<WorkItemDocument> {
    const item = await this.get(id);
    if (!item.isBlocked) return item;
    const now = new Date().toISOString();
    const a: WorkItemAudit = audit ?? { source: 'human-api', actorType: 'human', actorId: by || '' };
    const updated = await this.workItemModel
      .findOneAndUpdate(
        { id: item.id, isBlocked: true },
        {
          $set: { isBlocked: false, blockReason: '' },
          $push: {
            history: {
              action: 'unblocked' as WorkItemAction,
              at: now,
              source: a.source,
              actorType: a.actorType,
              actorId: a.actorId || '',
              note: '',
              status: item.status,
            },
          },
        },
        { new: true },
      )
      .exec();
    if (!updated) {
      throw new ConflictException(`Work item not blocked: ${item.id}`);
    }
    return updated;
  }

  /** 软删除（REQ-008）：非终态 → cancelled（终态，保留历史，默认列表隐藏）。 */
  async cancel(id: string, by = '', audit?: WorkItemAudit): Promise<WorkItemDocument> {
    const item = await this.get(id);
    return this.transition(item, 'cancelled', 'cancelled', by, '', { audit });
  }

  /**
   * 停滞超时自动重派（S2）：扫描 in-progress 且 updatedAt 超 TTL 的条目。
   * 首次停滞（autoRetryCount < MAX_STALL_RETRIES）→ 回收执行者重新 pending 并计数 +1；
   * 重试后仍停滞（autoRetryCount >= MAX_STALL_RETRIES）→ 标记阻塞等人工，不再自动重派。
   * 返回本次重派条数（阻塞为副作用）。
   */
  async sweepStalled(ttlMs = 30 * 60 * 1000): Promise<number> {
    const cutoff = new Date(Date.now() - ttlMs);
    const stalled = await this.workItemModel
      .find({ status: { $in: ['in-progress'] }, isBlocked: { $ne: true }, updatedAt: { $lt: cutoff } })
      .exec();

    let reassigned = 0;
    for (const item of stalled) {
      const now = new Date().toISOString();
      const retried = Number(item.autoRetryCount ?? 0);
      if (retried < MAX_STALL_RETRIES) {
        const result = await this.workItemModel
          .findOneAndUpdate(
            { id: item.id, status: item.status, updatedAt: { $lt: cutoff } },
            {
              $set: {
                status: 'pending' as WorkItemStatus,
                executorId: null,
                autoRetryCount: retried + 1,
              },
              $push: {
                history: {
                  action: 'stalled-reassign' as WorkItemAction,
                  at: now,
                  source: 'system' as const,
                  actorType: 'system' as const,
                  actorId: '',
                  note: '',
                  status: 'pending' as WorkItemStatus,
                },
              },
            },
            { new: true },
          )
          .exec();
        if (result) reassigned += 1;
      } else {
        const blockReason = `自动重派 ${MAX_STALL_RETRIES} 次后仍停滞，已阻塞等人工处理`;
        await this.workItemModel
          .findOneAndUpdate(
            { id: item.id, status: item.status, updatedAt: { $lt: cutoff } },
            {
              $set: { isBlocked: true, blockReason },
              $push: {
                history: {
                  action: 'blocked' as WorkItemAction,
                  at: now,
                  source: 'system' as const,
                  actorType: 'system' as const,
                  actorId: '',
                  note: blockReason,
                  reason: blockReason,
                  status: item.status,
                },
              },
            },
            { new: true },
          )
          .exec();
      }
    }
    return reassigned;
  }

  // ---- helpers ----

  /**
   * REQ-0255：为 task 生成人类可读编号 `<项目slug>-<1位字母><4位数字>`（电子表格式，A0001…A9999→B0001）。
   * 经 InternalApiClient 调 root backend projects 计数器端点原子取号（`kind: 'task'`），
   * 项目内并发不撞号；单项目容量上限 26×9999（letterIndex > 25 报错）。
   */
  private async assignTaskNumber(projectId: string): Promise<string> {
    const reserved = await this.internalApiClient.reserveNumber(projectId, { kind: 'task' });
    const n = Number(reserved?.startSeq);
    if (!Number.isFinite(n) || n < 1) {
      throw new Error('task number reserve returned invalid sequence');
    }
    const letterIndex = Math.floor((n - 1) / 9999);
    if (letterIndex > 25) {
      throw new BadRequestException('Task number capacity exceeded for this project (max 26×9999)');
    }
    const letter = String.fromCharCode(65 + letterIndex);
    const digits = String(((n - 1) % 9999) + 1).padStart(4, '0');
    const slug = String(reserved?.slug || '').trim() || projectId;
    return `${slug}-${letter}${digits}`;
  }

  private async findById(id: string): Promise<WorkItemDocument | null> {
    const lookup = isValidObjectId(id) ? { $or: [{ _id: id }, { id }] } : { id };
    return this.workItemModel.findOne(lookup).exec();
  }

  /**
   * REQ-0260 自动派发硬约束兜底（后端强制校验，违规抛 Forbidden/Conflict）：
   * 1. 已认领：executorId 必须在 seat_claims 中被员工认领；
   * 2. active：执行 bot 必须存在且 isActive=true；
   * 3. 项目归属：项目任务只接受同项目专属 bot 或全局 bot；全局任务只接受全局 bot；
   * 4. 会话 ≤3：该 bot 的 connector_session 活跃任务会话（scenario=task-execution, status=active）≥3 时拒绝；
   * 5. group 串行：任务带 groupSlug 且同 group 已有其它 in-progress 任务时拒绝。
   */
  private async assertAssignable(item: WorkItemDocument, executorId: string): Promise<void> {
    if (!executorId) {
      throw new BadRequestException('executorId is required');
    }
    const claim = await this.seatClaimModel.findOne({ agentBotId: executorId }).lean().exec();
    if (!claim) {
      throw new ForbiddenException(`Bot '${executorId}' is not claimed by any employee`);
    }
    const bot = await this.agentModel.findOne({ id: executorId }).lean().exec();
    if (!bot) {
      throw new ForbiddenException(`Bot '${executorId}' not found`);
    }
    if (bot.isActive !== true) {
      throw new ForbiddenException(`Bot '${executorId}' is not active`);
    }
    const botProjectId = String(bot.projectId || '').trim();
    const taskProjectId = String(item.projectId || '').trim();
    const projectAllowed = taskProjectId
      ? botProjectId === '' || botProjectId === taskProjectId
      : botProjectId === '';
    if (!projectAllowed) {
      throw new ForbiddenException(
        `Bot '${executorId}' belongs to project '${botProjectId || '(global)'}' and cannot run task '${item.id}' in project '${taskProjectId || '(global)'}'`,
      );
    }
    const activeSessions = await this.connectorSessionModel
      .countDocuments({
        agentId: executorId,
        scenario: 'task-execution',
        status: 'active',
        taskId: { $ne: item.id },
      })
      .exec();
    if (activeSessions >= 3) {
      throw new ConflictException(
        `Bot '${executorId}' already has ${activeSessions} active task session(s); max 3`,
      );
    }
    const groupSlug = String(item.groupSlug || '').trim();
    if (groupSlug) {
      const otherInProgress = await this.workItemModel
        .countDocuments({
          groupSlug,
          status: 'in-progress' as WorkItemStatus,
          id: { $ne: item.id },
        })
        .exec();
      if (otherInProgress > 0) {
        throw new ConflictException(
          `Group '${groupSlug}' already has ${otherInProgress} in-progress task(s); tasks in a group run serially`,
        );
      }
    }
  }

  private assertAssignee(item: WorkItemDocument, by: string): void {
    if (item.assignee && by && item.assignee !== by) {
      throw new ForbiddenException(`Only assignee '${item.assignee}' can accept/reject`);
    }
  }

  /**
   * 任务指定执行 Bot 后向该 agent 发 inner-message。
   * 规则（2026-11-17 确认）：assignee 人初步分配不发；仅 executorId 指定后发消息（agent → executorId）。
   */
  private async notifyExecutor(item: WorkItemDocument, eventType: string): Promise<void> {
    if (!item.executorId || item.type !== 'task') return;
    try {
      await this.innerMessageModel.create({
        mode: 'direct',
        eventType,
        senderAgentId: 'system',
        receiverAgentId: item.executorId,
        title: `任务指派：${item.title}`,
        content: `你被指派了任务「${item.title}」`,
        payload: { taskId: item.id, type: item.type, title: item.title, status: item.status },
        source: 'work-queue',
      });
    } catch (e) {
      this.logger.warn(`notifyExecutor failed for ${item.id}: ${(e as Error).message}`);
    }
  }

  /**
   * 状态迁移：校验合法迁移 + 原子条件更新（防竞态）。
   * - requireUnowned：领取要求当前无主（防双领）。
   * - keepExecutor：非归属转移（提交/验收/继续）不写 executorId，保留执行该任务的 bot。
   */
  private async transition(
    item: WorkItemDocument,
    to: WorkItemStatus,
    action: WorkItemAction,
    from: string,
    toExecutor: string,
    opts: {
      requireUnowned?: boolean;
      allowSameOwner?: boolean;
      extraSet?: Record<string, unknown>;
      reason?: string;
      keepExecutor?: boolean;
      audit?: WorkItemAudit;
      note?: string;
    } = {},
  ): Promise<WorkItemDocument> {
    if (to !== item.status && !WORK_ITEM_TRANSITIONS[item.status].includes(to)) {
      throw new ConflictException(`Invalid transition: ${item.type} ${item.status} -> ${to}`);
    }

    const now = new Date().toISOString();
    const guard: Record<string, unknown> = { id: item.id, status: item.status };
    if (opts.requireUnowned) {
      guard.$or = [{ executorId: null }, { executorId: { $exists: false } }];
    }
    // 审计四要素（REQ-0256）：reason 归一为 note，reason 保留兼容旧读取方。
    const audit: WorkItemAudit = opts.audit ?? {
      source: 'human-api',
      actorType: 'human',
      actorId: from || '',
    };
    const note = opts.note ?? opts.reason ?? '';

    const updated = await this.workItemModel
      .findOneAndUpdate(
        guard,
        {
          $set: {
            status: to,
            ...(opts.keepExecutor ? {} : { executorId: toExecutor || null }),
            ...(opts.extraSet || {}),
          },
          $push: {
            history: {
              action,
              at: now,
              source: audit.source,
              actorType: audit.actorType,
              actorId: audit.actorId || '',
              note,
              ...(opts.reason ? { reason: opts.reason } : {}),
              status: to,
            },
          },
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
          { id: task.parentId, type: 'requirement', status: { $ne: 'done' } },
          { $set: { status: 'done' as WorkItemStatus } },
        )
        .exec();
      this.logger.log(`Requirement ${task.parentId} marked done (all tasks done)`);
    }
  }

  /** 供 connectors（REQ-006）复用的查询：按执行者/项目拉取可领条目 */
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
   * - executorId ∈ executorIds（员工认领 bot / 专属助理 bot）
   * - 或 负责人为该员工（assignee = employeeId）：责任人是本人时无论当前执行者是谁都下发，
   *   这样验收完成后 executorId 被历史数据改写为员工本人的 done 条目仍在队列中。
   * 两个条件取并集；既不由该员工的 bot 执行、负责人也不是该员工的条目不返回。
   */
  async listForEmployee(
    executorIds: string[],
    employeeId: string,
    statuses: WorkItemStatus[] = [
      'pending', 'in-progress', 'bot-completed', 'awaiting-review', 'done',
    ],
  ): Promise<WorkItemDocument[]> {
    const or: Array<Record<string, unknown>> = [];
    if (executorIds.length > 0) {
      or.push({ executorId: { $in: executorIds } });
    }
    if (employeeId) {
      or.push({ assignee: employeeId });
    }
    if (or.length === 0) return [];
    return this.workItemModel
      .find({ status: { $in: statuses }, $or: or })
      .sort({ createdAt: -1 })
      .limit(100)
      .exec();
  }

  /**
   * 供 ConnectorGateway 反向推送任务用：返回员工可见项目范围内的「任务池」未分配任务
   * （type=task 且 assignee/executorId 均空），供 Rock 看板「任务池」列展示与领取。
   * 范围按员工可见项目（projectId ∈ projectIds）过滤；无可见项目时返回空。
   */
  async listPoolTasks(projectIds: string[]): Promise<WorkItemDocument[]> {
    if (projectIds.length === 0) return [];
    return this.workItemModel
      .find({
        type: 'task',
        status: { $ne: 'cancelled' as WorkItemStatus },
        assignee: { $in: [null, ''] },
        executorId: { $in: [null, ''] },
        projectId: { $in: projectIds },
      })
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

  /**
   * 任务执行会话（REQ-0263）：按 taskId 查询 connector_session 中
   * scenario=task-execution 的会话，供任务详情跳转会话详情页。
   */
  async listTaskSessions(taskId: string): Promise<Array<{
    sessionId: string;
    agentId: string;
    status: string;
    createdAt?: string;
    updatedAt?: string;
  }>> {
    if (!taskId) return [];
    const docs = await this.connectorSessionModel
      .find({ taskId, scenario: 'task-execution' })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    return docs.map((s) => ({
      sessionId: String(s.sessionId),
      agentId: String(s.agentId),
      status: String(s.status),
      ...(s.createdAt ? { createdAt: new Date(s.createdAt).toISOString() } : {}),
      ...(s.updatedAt ? { updatedAt: new Date(s.updatedAt).toISOString() } : {}),
    }));
  }
}
