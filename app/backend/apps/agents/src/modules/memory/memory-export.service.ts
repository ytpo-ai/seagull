import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AgentMemory, AgentMemoryDocument } from '@agent/schemas/agent-memory.schema';
import { MemoryProviderRegistry } from './memory-provider.registry';

export interface ExportedMemoryMetadata {
  id: string;
  agentId: string;
  memoryRefId?: string;
  scopeType: 'self' | 'team' | 'org';
  scopeId: string;
  tier: 'core' | 'episodic' | 'semantic';
  kind: string;
  status: 'candidate' | 'active' | 'superseded' | 'archived';
  tags: string[];
  dedupKey: string;
}

export interface ExportedMemoryContent {
  memoryRefId: string;
  content?: string;
  error?: string;
}

export interface MemoryExportPackage {
  agentId: string;
  exportedAt: string;
  /** 编排层元数据（Mongo） */
  metadata: ExportedMemoryMetadata[];
  /** Mem0 内容快照（自包含，逐条对齐 metadata.memoryRefId） */
  contentSnapshot: {
    provider: 'mem0';
    entries: ExportedMemoryContent[];
  };
  /** 单条拉取失败明细（S2 引用失效救援：不毁整包） */
  snapshotErrors: ExportedMemoryContent[];
}

/**
 * 记忆随行导出（B6）：导出 = Mongo 元数据 + Mem0 内容快照，打包为自包含包。
 * M1 落骨架（元数据 + 引用 ID）；M5 补齐 Mem0 内容快照，供「agent 可打包/可分发」人才市场预留。
 */
@Injectable()
export class MemoryExportService {
  private readonly logger = new Logger(MemoryExportService.name);

  constructor(
    @InjectModel(AgentMemory.name) private readonly agentMemoryModel: Model<AgentMemoryDocument>,
    private readonly registry: MemoryProviderRegistry,
  ) {}

  async export(agentId: string): Promise<MemoryExportPackage> {
    const metadata = (await this.agentMemoryModel.find({ agentId }).lean().exec()) as unknown as ExportedMemoryMetadata[];
    const memoryRefIds = metadata
      .map((item) => item.memoryRefId)
      .filter((value): value is string => Boolean(value));

    const provider = this.registry.get('mem0');
    const entries: ExportedMemoryContent[] = [];
    if (provider?.fetchContents && memoryRefIds.length) {
      const fetched = await provider.fetchContents(memoryRefIds);
      entries.push(...fetched);
    }

    const snapshotErrors = entries.filter((entry) => entry.error);
    if (snapshotErrors.length) {
      this.logger.warn(
        `Memory export snapshot had ${snapshotErrors.length} errors for agent ${agentId}: ${snapshotErrors
          .map((entry) => entry.memoryRefId)
          .join(', ')}`,
      );
    }

    return {
      agentId,
      exportedAt: new Date().toISOString(),
      metadata,
      contentSnapshot: {
        provider: 'mem0',
        entries,
      },
      snapshotErrors,
    };
  }
}
