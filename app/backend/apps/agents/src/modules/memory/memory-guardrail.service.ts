import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { AgentMemory, AgentMemoryDocument } from '@agent/schemas/agent-memory.schema';
import { MemoryScopeType, MemoryStatus } from './contracts/memory-provider.interface';

export type RoleTier = 'core_kernel' | 'manager' | 'executor' | 'intern';

export interface WriteCandidateInput {
  id?: string;
  agentId: string;
  memoryRefId?: string;
  scopeType: MemoryScopeType;
  scopeId: string;
  tier: string;
  kind: string;
  evaluation?: { importance?: number; outcomeScore?: number; accessCount?: number };
  provenance: { source: string; refId?: string; runId?: string; messageIds?: string[]; provider?: string };
  tags?: string[];
  dedupKey: string;
}

/**
 * 记忆编排层护栏（CRITICAL #4）：G-5 防投毒 / 审核态 promote / provenance 溯源 / scope 权限（D-015）。
 * 全部在 Seagull 编排层 Mongo `agent_memories` 强制执行，不依赖 Mem0 自身能力。
 */
@Injectable()
export class MemoryGuardrailService {
  constructor(
    @InjectModel(AgentMemory.name) private readonly agentMemoryModel: Model<AgentMemoryDocument>,
  ) {}

  /** D-015：角色 → 可读 scope（专属助理隔离：executor 下仅 self 的特例由调用方按 roleCode 再收窄） */
  resolveReadableScopes(roleTier?: RoleTier | string): MemoryScopeType[] {
    switch (roleTier) {
      case 'core_kernel':
        return ['self', 'team', 'org'];
      case 'manager':
      case 'executor':
        return ['self', 'team'];
      case 'intern':
        return [];
      default:
        return ['self'];
    }
  }

  /** G-5：core 层与 team/org 记忆需审核位 promote；self 的 episodic/semantic 默认也走 candidate（agent 只能写 candidate） */
  requiresReview(tier: string, scopeType: MemoryScopeType): boolean {
    return tier === 'core' || scopeType === 'team' || scopeType === 'org';
  }

  /** 写入候选元数据（编排层真相源，只存元数据不存内容 D-031；provenance 必填；幂等按 dedupKey） */
  async writeCandidate(input: WriteCandidateInput): Promise<AgentMemoryDocument> {
    if (!input.provenance?.source && !input.provenance?.provider) {
      throw new Error('memory provenance is required (guardrail)');
    }
    const existing = await this.agentMemoryModel.findOne({ dedupKey: input.dedupKey }).lean().exec();
    if (existing) {
      return existing as unknown as AgentMemoryDocument;
    }
    return this.agentMemoryModel.create({
      id: input.id || randomUUID(),
      agentId: input.agentId,
      memoryRefId: input.memoryRefId,
      scopeType: input.scopeType,
      scopeId: input.scopeId,
      tier: input.tier,
      kind: input.kind,
      evaluation: {
        importance: input.evaluation?.importance ?? 0,
        outcomeScore: input.evaluation?.outcomeScore ?? 0,
        accessCount: input.evaluation?.accessCount ?? 0,
        lastAccessedAt: null,
      },
      provenance: input.provenance,
      status: 'candidate' as MemoryStatus,
      tags: input.tags || [],
      dedupKey: input.dedupKey,
    });
  }

  /** 审核位 promote：candidate → active（防投毒 G-5；调用方负责权限校验） */
  async promote(id: string): Promise<AgentMemoryDocument | null> {
    return this.agentMemoryModel
      .findOneAndUpdate({ id, status: 'candidate' }, { $set: { status: 'active' } }, { new: true })
      .exec();
  }

  /** 失效只标不删（D3）：active → superseded */
  async supersede(id: string): Promise<AgentMemoryDocument | null> {
    return this.agentMemoryModel
      .findOneAndUpdate({ id, status: 'active' }, { $set: { status: 'superseded' } }, { new: true })
      .exec();
  }

  /** 归档 */
  async archive(id: string): Promise<AgentMemoryDocument | null> {
    return this.agentMemoryModel
      .findOneAndUpdate({ id }, { $set: { status: 'archived' } }, { new: true })
      .exec();
  }

  /** 评价回流：记录引用/结果分数（M4 HR 考核完整闭环，M1 落写回方法） */
  async recordEvaluation(
    id: string,
    patch: { outcomeScore?: number; importance?: number; accessCount?: number },
  ): Promise<void> {
    const set: Record<string, unknown> = {};
    if (patch.outcomeScore !== undefined) set['evaluation.outcomeScore'] = patch.outcomeScore;
    if (patch.importance !== undefined) set['evaluation.importance'] = patch.importance;
    if (patch.accessCount !== undefined) set['evaluation.accessCount'] = patch.accessCount;
    if (Object.keys(set).length) {
      await this.agentMemoryModel.updateOne({ id }, { $set: set }).exec();
    }
  }
}
