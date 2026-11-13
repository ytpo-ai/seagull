import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AgentMemory, AgentMemoryDocument } from '@agent/schemas/agent-memory.schema';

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

export interface MemoryExportPackage {
  agentId: string;
  exportedAt: string;
  /** 编排层元数据（Mongo） */
  metadata: ExportedMemoryMetadata[];
  contentSnapshot: {
    provider: 'mem0';
    note: string;
    /** Mem0 记忆引用 ID；M5 完整实现时拉取内容快照并打包为自包含包 */
    memoryRefIds: string[];
  };
}

/**
 * 记忆随行导出（B6）：导出 = Mongo 元数据 + Mem0 内容快照，打包为自包含包。
 * M1 只落骨架（元数据 + 引用 ID），Mem0 内容快照打包在 M5 完整实现。
 */
@Injectable()
export class MemoryExportService {
  constructor(
    @InjectModel(AgentMemory.name) private readonly agentMemoryModel: Model<AgentMemoryDocument>,
  ) {}

  async export(agentId: string): Promise<MemoryExportPackage> {
    const metadata = (await this.agentMemoryModel.find({ agentId }).lean().exec()) as unknown as ExportedMemoryMetadata[];
    const memoryRefIds = metadata
      .map((item) => item.memoryRefId)
      .filter((value): value is string => Boolean(value));

    return {
      agentId,
      exportedAt: new Date().toISOString(),
      metadata,
      contentSnapshot: {
        provider: 'mem0',
        note: 'M5 完整实现：拉取 Mem0 内容快照并打包为自包含包',
        memoryRefIds,
      },
    };
  }
}
