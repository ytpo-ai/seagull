import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  buildMessageCenterEvent,
  MESSAGE_BUS,
  MESSAGE_CENTER_EVENT_SOURCE_AGENTS,
  type MessageBus,
} from '@libs/infra';
import { AgentRun, AgentRunDocument } from '../../schemas/agent-run.schema';
import { AgentMessage, AgentMessageDocument } from '../../schemas/agent-message.schema';
import { Agent } from '@agent/schemas/agent.schema';
import { RuntimeOrchestratorService, RuntimeRunContext } from '../runtime/runtime-orchestrator.service';
import { Task } from '../../../../../src/shared/types';

interface AgentBudgetConfig {
  period: 'day' | 'week' | 'month';
  limit: number;
  unit: 'runCount' | 'dailyCost';
}

interface AgentTaskExecutionContext {
  actor?: {
    employeeId?: string;
  };
  collaborationContext?: Record<string, unknown>;
  approval?: {
    approved?: boolean;
    approvalId?: string;
    approverId?: string;
    reason?: string;
  };
}

const AGENT_BUDGET_PERIOD_SET = new Set(['day', 'week', 'month']);
const AGENT_BUDGET_UNIT_SET = new Set(['runCount', 'dailyCost']);

@Injectable()
export class AgentBudgetPolicyService {
  private readonly logger = new Logger(AgentBudgetPolicyService.name);

  constructor(
    @InjectModel(AgentRun.name) private readonly agentRunModel: Model<AgentRunDocument>,
    @InjectModel(AgentMessage.name) private readonly agentMessageModel: Model<AgentMessageDocument>,
    private readonly runtimeOrchestrator: RuntimeOrchestratorService,
    @Inject(MESSAGE_BUS) private readonly messageBus: MessageBus,
  ) {}

  async applyAgentBudgetGate(
    agent: Agent,
    runtimeAgentId: string,
    task: Task,
    runtimeContext: RuntimeRunContext,
    context?: AgentTaskExecutionContext,
  ): Promise<void> {
    const budgetConfig = this.parseAgentBudgetConfig(agent.config);
    if (!budgetConfig) {
      return;
    }

    const usage = await this.evaluateAgentBudgetUsage(runtimeAgentId, budgetConfig, runtimeContext.resumed);
    if (!usage.exceeded) {
      return;
    }

    const approval = context?.approval;
    const approved = approval?.approved === true;
    const quotaPayload = {
      gate: 'agent_budget',
      period: budgetConfig.period,
      unit: budgetConfig.unit,
      limit: budgetConfig.limit,
      usedBefore: usage.usedBefore,
      usedAfter: usage.usedAfter,
      periodStart: usage.periodStart.toISOString(),
      periodEnd: usage.periodEnd.toISOString(),
    };

    if (budgetConfig.unit === 'dailyCost') {
      if (approved) {
        const approverId = approval?.approverId || context?.actor?.employeeId;
        await this.runtimeOrchestrator.recordPermissionDecision({
          runId: runtimeContext.runId,
          agentId: runtimeAgentId,
          sessionId: runtimeContext.sessionId,
          taskId: task.id,
          traceId: runtimeContext.traceId,
          approved: true,
          payload: {
            ...quotaPayload,
            approvalId: approval?.approvalId,
            approverId,
            reason: approval?.reason || 'daily cost quota approval granted',
          },
        });
        return;
      }

      await this.publishAgentDailyCostExceededEvent({
        agent,
        runtimeAgentId,
        task,
        runtimeContext,
        context,
        budgetConfig,
        usage,
      });
      throw new BadRequestException(
        `Agent daily cost quota exceeded and execution blocked. period=${budgetConfig.period}, limit=${budgetConfig.limit}, used=${usage.usedAfter}. Please check Message Center system alerts for details.`,
      );
    }

    if (approved) {
      const approverId = approval?.approverId || context?.actor?.employeeId;
      await this.runtimeOrchestrator.resumeRunWithActor(runtimeContext.runId, {
        actorId: approverId || 'approval-system',
        actorType: approverId ? 'employee' : 'system',
        reason: approval?.reason || 'quota approval granted',
      });
      await this.runtimeOrchestrator.recordPermissionDecision({
        runId: runtimeContext.runId,
        agentId: runtimeAgentId,
        sessionId: runtimeContext.sessionId,
        taskId: task.id,
        traceId: runtimeContext.traceId,
        approved: true,
        payload: {
          ...quotaPayload,
          approvalId: approval?.approvalId,
          approverId,
          reason: approval?.reason || 'quota approval granted',
        },
      });
      return;
    }

    await this.runtimeOrchestrator.pauseRunWithActor(runtimeContext.runId, {
      actorId: context?.actor?.employeeId || 'system',
      actorType: context?.actor?.employeeId ? 'employee' : 'system',
      reason: 'quota exceeded, approval required',
    });
    await this.runtimeOrchestrator.recordPermissionAsked({
      runId: runtimeContext.runId,
      agentId: runtimeAgentId,
      sessionId: runtimeContext.sessionId,
      taskId: task.id,
      traceId: runtimeContext.traceId,
      payload: {
        ...quotaPayload,
        requestType: 'quota.exceeded',
        message: 'Agent quota exceeded and approval is required to continue execution',
      },
    });

    throw new BadRequestException(
      `Agent quota exceeded and run paused for approval. period=${budgetConfig.period}, limit=${budgetConfig.limit}, used=${usage.usedAfter}`,
    );
  }

  private isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private parseAgentBudgetConfig(config: unknown): AgentBudgetConfig | null {
    if (!this.isPlainObject(config)) {
      return null;
    }

    const budget = (config as Record<string, unknown>).budget;
    if (budget === undefined || budget === null) {
      return null;
    }
    if (!this.isPlainObject(budget)) {
      throw new BadRequestException('agent.config.budget must be a JSON object');
    }

    const periodRaw = String((budget as Record<string, unknown>).period || '')
      .trim()
      .toLowerCase();
    const limitRaw = Number((budget as Record<string, unknown>).limit);
    const unitRaw = String((budget as Record<string, unknown>).unit || 'runCount').trim();

    if (!periodRaw || !AGENT_BUDGET_PERIOD_SET.has(periodRaw)) {
      throw new BadRequestException('agent.config.budget.period must be one of day/week/month');
    }
    if (!Number.isFinite(limitRaw) || limitRaw < 0) {
      throw new BadRequestException('agent.config.budget.limit must be a non-negative number');
    }
    if (!AGENT_BUDGET_UNIT_SET.has(unitRaw)) {
      throw new BadRequestException('agent.config.budget.unit must be runCount or dailyCost');
    }

    if (unitRaw === 'dailyCost' && periodRaw !== 'day') {
      throw new BadRequestException('agent.config.budget.period must be day when unit=dailyCost');
    }

    return {
      period: periodRaw as AgentBudgetConfig['period'],
      limit: unitRaw === 'runCount' ? Math.floor(limitRaw) : limitRaw,
      unit: unitRaw as AgentBudgetConfig['unit'],
    };
  }

  private async evaluateAgentBudgetUsage(
    agentId: string,
    budgetConfig: AgentBudgetConfig,
    resumedRun: boolean,
  ): Promise<{
    usedBefore: number;
    usedAfter: number;
    exceeded: boolean;
    periodStart: Date;
    periodEnd: Date;
  }> {
    if (budgetConfig.unit === 'dailyCost') {
      return this.evaluateAgentDailyCostUsage(agentId, budgetConfig, resumedRun);
    }

    const periodStart = this.resolveBudgetPeriodStart(budgetConfig.period);
    const periodEnd = new Date();
    const usedAfter = await this.agentRunModel
      .countDocuments({
        agentId,
        startedAt: {
          $gte: periodStart,
          $lte: periodEnd,
        },
      })
      .exec();
    const usedBefore = resumedRun ? usedAfter : Math.max(0, usedAfter - 1);

    return {
      usedBefore,
      usedAfter,
      exceeded: usedAfter > budgetConfig.limit,
      periodStart,
      periodEnd,
    };
  }

  private async evaluateAgentDailyCostUsage(
    agentId: string,
    budgetConfig: AgentBudgetConfig,
    resumedRun: boolean,
  ): Promise<{
    usedBefore: number;
    usedAfter: number;
    exceeded: boolean;
    periodStart: Date;
    periodEnd: Date;
  }> {
    const periodStart = this.resolveBudgetPeriodStart('day');
    const periodEnd = new Date();
    const aggregate = await this.agentMessageModel
      .aggregate<{ totalCost: number }>([
        {
          $match: {
            agentId,
            role: 'assistant',
            createdAt: {
              $gte: periodStart,
              $lte: periodEnd,
            },
          },
        },
        {
          $group: {
            _id: null,
            totalCost: {
              $sum: {
                $ifNull: ['$cost', 0],
              },
            },
          },
        },
      ])
      .exec();

    const usedAfter = Number(aggregate[0]?.totalCost || 0);
    const usedBefore = resumedRun ? usedAfter : Number(Math.max(0, usedAfter));

    return {
      usedBefore,
      usedAfter,
      exceeded: usedAfter > budgetConfig.limit,
      periodStart,
      periodEnd,
    };
  }

  private async publishAgentDailyCostExceededEvent(input: {
    agent: Agent;
    runtimeAgentId: string;
    task: Task;
    runtimeContext: RuntimeRunContext;
    context?: AgentTaskExecutionContext;
    budgetConfig: AgentBudgetConfig;
    usage: {
      usedBefore: number;
      usedAfter: number;
      exceeded: boolean;
      periodStart: Date;
      periodEnd: Date;
    };
  }): Promise<void> {
    const receiverId = this.resolveAlertReceiverId(input.context);
    const taskTitle = String(input.task.title || '').trim() || input.task.id || '未命名任务';
    const occurredAt = new Date().toISOString();
    const event = buildMessageCenterEvent({
      eventType: 'agent.cost.exceeded',
      source: MESSAGE_CENTER_EVENT_SOURCE_AGENTS,
      occurredAt,
      traceId: input.runtimeContext.traceId,
      data: {
        receiverId,
        messageType: 'system_alert',
        title: 'Agent 每日 Cost 额度已超限',
        content: `Agent「${input.agent.name}」今日已消耗 $${input.usage.usedAfter.toFixed(6)}，超出额度 $${input.budgetConfig.limit.toFixed(6)}，任务「${taskTitle}」已被拦截。`,
        bizKey: `agent-cost-exceeded:${input.runtimeAgentId}:${input.runtimeContext.runId}`,
        priority: 'high',
        extra: {
          agentId: input.runtimeAgentId,
          agentName: input.agent.name,
          runId: input.runtimeContext.runId,
          sessionId: input.runtimeContext.sessionId,
          taskId: input.task.id,
          taskTitle,
          traceId: input.runtimeContext.traceId,
          period: input.budgetConfig.period,
          unit: input.budgetConfig.unit,
          limit: input.budgetConfig.limit,
          usedAfter: input.usage.usedAfter,
          periodStart: input.usage.periodStart.toISOString(),
          periodEnd: input.usage.periodEnd.toISOString(),
        },
      },
    });

    try {
      await this.messageBus.publish('message-center.events', { payload: event });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error || 'unknown');
      this.logger.warn(
        `Publish agent cost exceeded message-center event failed: agentId=${input.runtimeAgentId} runId=${input.runtimeContext.runId} reason=${reason}`,
      );
    }
  }

  private resolveAlertReceiverId(context?: AgentTaskExecutionContext): string | undefined {
    const actorId = String(context?.actor?.employeeId || '').trim();
    const collaboration = this.toRecord(context?.collaborationContext);
    const initiatorId = String(collaboration?.initiatorId || '').trim();
    const initiator = this.toRecord(collaboration?.initiator);
    const initiatorUserId = String(initiator?.id || '').trim();

    if (actorId && !this.isSystemActorId(actorId)) {
      return actorId;
    }

    return initiatorId || initiatorUserId || (actorId || undefined);
  }

  private isSystemActorId(actorId: string): boolean {
    const normalized = String(actorId || '').trim().toLowerCase();
    if (!normalized) {
      return false;
    }
    if (
      normalized === 'legacy-service'
      || normalized === 'system'
      || normalized === 'approval-system'
      || normalized === 'agents-service'
    ) {
      return true;
    }
    return normalized.endsWith('-service');
  }

  private toRecord(value: unknown): Record<string, unknown> | undefined {
    return this.isPlainObject(value) ? value : undefined;
  }

  private resolveBudgetPeriodStart(period: AgentBudgetConfig['period']): Date {
    const now = new Date();
    if (period === 'day') {
      return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }
    if (period === 'week') {
      const day = now.getDay();
      const diffToMonday = (day + 6) % 7;
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday);
    }
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }
}
