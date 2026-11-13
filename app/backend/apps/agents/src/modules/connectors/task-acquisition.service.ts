import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Agent, AgentDocument } from '../../schemas/agent.schema';
import { AgentRole, AgentRoleDocument } from '../../schemas/agent-role.schema';
import { WorkQueueService } from '../work-queue/work-queue.service';
import { ConnectorSessionService } from './connector-session.service';
import { resolveRoleTier } from './contracts/role-tier.resolver';
import type { ClaimResult, TaskAcquisition } from './contracts/task-acquisition.types';
import type { WorkItemDocument } from '../../schemas/work-item.schema';

const CLAIM_LEASE_TTL_SECS = 1800;

/**
 * 形态 A 领取任务端点（EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD §2）：
 * - listTasks：按 session 绑定的 agent 角色/职级拉取可领队列条目（pull 为主）。
 * - claim：带租约的原子领取（claim_granted/refused/waited + lease TTL + owner recovery）。
 */
@Injectable()
export class TaskAcquisitionService {
  constructor(
    private readonly workQueue: WorkQueueService,
    private readonly sessionService: ConnectorSessionService,
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
    @InjectModel(AgentRole.name) private readonly agentRoleModel: Model<AgentRoleDocument>,
  ) {}

  async listTasks(agentId: string, sessionId: string): Promise<TaskAcquisition[]> {
    await this.sessionService.assertOwnedSession(agentId, sessionId);
    const tier = await this.resolveAgentTier(agentId);
    const items = await this.workQueue.listClaimable({ roleTier: tier });
    return items.map((item) => this.toTaskAcquisition(item));
  }

  async claim(agentId: string, sessionId: string, taskId: string): Promise<ClaimResult> {
    await this.sessionService.assertOwnedSession(agentId, sessionId);
    const tier = await this.resolveAgentTier(agentId);
    const result = await this.workQueue.claimWithLease(taskId, { owner: agentId, roleTier: tier }, CLAIM_LEASE_TTL_SECS);
    return {
      outcome: result.outcome,
      lease: result.lease,
      currentOwner: result.currentOwner,
      reason: result.reason,
    };
  }

  private async resolveAgentTier(agentId: string): Promise<string> {
    const agent = await this.agentModel.findOne({ $or: [{ _id: agentId }, { id: agentId }] }).exec();
    if (!agent) {
      throw new NotFoundException(`Agent not found: ${agentId}`);
    }
    const role = await this.agentRoleModel.findOne({ id: agent.roleId }).lean().exec();
    return resolveRoleTier(role?.code);
  }

  private toTaskAcquisition(item: WorkItemDocument): TaskAcquisition {
    return {
      taskId: item.id,
      type: item.type,
      title: item.title,
      description: item.description || '',
      status: item.status,
      wakeAt: item.wakeAt,
      wakeEvent: item.wakeEvent,
    };
  }
}
