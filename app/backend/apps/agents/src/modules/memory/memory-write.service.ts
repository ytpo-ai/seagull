import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  MemoryKind,
  MemoryScope,
  MemoryTier,
} from './contracts/memory-provider.interface';
import { MemoryProviderRegistry } from './memory-provider.registry';
import { MemoryGuardrailService } from './memory-guardrail.service';

export interface WriteMemoryInput {
  agentId: string;
  scope: MemoryScope;
  tier: MemoryTier;
  kind: MemoryKind;
  /** 记忆内容（写入 Mem0 内容真相源；编排元数据不存内容 D-031） */
  contents: string[];
  provenance: { source: 'run' | 'meeting' | 'chat' | 'manual' | 'import'; refId?: string; runId?: string; provider?: string };
  tags?: string[];
  /** 幂等键（runId/meetingId + attempt） */
  attemptId: string;
}

export interface WriteMemoryResult {
  memoryRefIds: string[];
  status: 'candidate';
  eventId?: string;
}

/**
 * 写入/评价回流编排：编排层写元数据 → SPI → Mem0 add → 回填 memoryRefId。
 * 抽取触发（MemoryExtractor）与 HR 考核是 P1/M4 交付，本服务落通「写内容 + 写元数据」闭环能力。
 */
@Injectable()
export class MemoryWriteService {
  constructor(
    private readonly registry: MemoryProviderRegistry,
    private readonly guardrail: MemoryGuardrailService,
  ) {}

  async writeThrough(input: WriteMemoryInput): Promise<WriteMemoryResult> {
    const provider = this.registry.get('mem0');
    if (!provider) {
      throw new Error('no memory provider registered');
    }

    const records = input.contents.map((_, index) => ({
      id: randomUUID(),
      agentId: input.agentId,
      scope: input.scope,
      tier: input.tier,
      kind: input.kind,
      evaluation: { importance: 0, outcomeScore: 0, accessCount: 0 },
      provenance: input.provenance,
      status: 'candidate' as const,
      tags: input.tags || [],
    }));

    // 1. 内容写外部真相源（Mem0）
    const writeResult = await provider.write?.({
      records,
      contents: input.contents,
      attemptId: input.attemptId,
      mode: 'append',
    });
    const memoryIds = writeResult?.memoryIds || [];

    // 2. 元数据写编排层真相源（Mongo），回填 memoryRefId
    for (let i = 0; i < records.length; i++) {
      await this.guardrail.writeCandidate({
        id: records[i].id,
        agentId: input.agentId,
        memoryRefId: memoryIds[i],
        scopeType: input.scope.type,
        scopeId: input.scope.id,
        tier: input.tier,
        kind: input.kind,
        evaluation: records[i].evaluation,
        provenance: input.provenance,
        tags: input.tags || [],
        dedupKey: `${input.kind}:${input.scope.type}:${input.scope.id}:${input.attemptId}:${i}`,
      });
    }

    return { memoryRefIds: memoryIds, status: 'candidate', eventId: writeResult?.eventId };
  }
}
