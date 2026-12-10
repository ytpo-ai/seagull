import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Agent, AgentDocument } from '../../../schemas/agent.schema';
import { InternalApiClient } from '../internal-api-client.service';
import { ToolExecutionContext } from '../tool-execution-context.type';

type ReserveKind = 'plan' | 'requirement';

/**
 * 编号登记工具处理器（PLAN-0294 / REQ-0222）：
 * 解析调用方绑定项目 + 鉴权限制（bot 只能对自己绑定项目 reserve），
 * 再经 InternalApiClient 调 root backend 的 projects 计数器端点原子分配编号。
 */
@Injectable()
export class NumberToolHandler {
  private readonly logger = new Logger(NumberToolHandler.name);

  constructor(
    private readonly internalApiClient: InternalApiClient,
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
  ) {}

  async reserve(
    parameters: any,
    agentId?: string,
    executionContext?: ToolExecutionContext,
  ): Promise<{ projectId: string; kind: string; startSeq: number; endSeq: number; numbers: string[] }> {
    const kind = String(parameters?.kind || '').trim() as ReserveKind;
    if (kind !== 'plan' && kind !== 'requirement') {
      throw new Error('number.reserve requires kind: plan | requirement');
    }

    const count = this.normalizeCount(parameters?.count);
    const init =
      typeof parameters?.init === 'number' && Number.isFinite(parameters.init)
        ? parameters.init
        : undefined;

    const projectId = await this.resolveProjectId(parameters?.projectId, agentId, executionContext);

    const result = await this.internalApiClient.reserveNumber(projectId, {
      kind,
      ...(count ? { count } : {}),
      ...(init !== undefined ? { init } : {}),
    });

    this.logger.log(
      `[number_reserve] projectId=${projectId} kind=${kind} numbers=${(result?.numbers || []).join(',')}`,
    );
    return result;
  }

  private normalizeCount(value: unknown): number {
    if (value === undefined || value === null) return 1;
    const n = Math.floor(Number(value));
    if (!Number.isFinite(n)) return 1;
    return Math.max(1, Math.min(100, n));
  }

  /** 解析调用方绑定项目：project key → auth.projectId；bot key → agent.projectId。 */
  private async resolveProjectId(
    explicitProjectId: unknown,
    agentId: string | undefined,
    executionContext?: ToolExecutionContext,
  ): Promise<string> {
    const authMode = String(executionContext?.auth?.mode || '').trim().toLowerCase();
    const resolved =
      authMode === 'project-api-key'
        ? String(executionContext?.auth?.projectId || '').trim()
        : await this.resolveAgentProjectId(agentId);

    if (!resolved) {
      throw new Error('当前 bot 未绑定项目，无法分配编号');
    }

    const explicit =
      explicitProjectId === undefined || explicitProjectId === null
        ? ''
        : String(explicitProjectId).trim();
    if (explicit && explicit !== resolved) {
      throw new Error(`projectId 与绑定项目不一致: ${explicit} != ${resolved}`);
    }
    return resolved;
  }

  private async resolveAgentProjectId(agentId: string | undefined): Promise<string> {
    const id = String(agentId || '').trim();
    if (!id) return '';
    const query = Types.ObjectId.isValid(id)
      ? { $or: [{ id }, { _id: new Types.ObjectId(id) }] }
      : { id };
    const agent = await this.agentModel.findOne(query).select({ projectId: 1 }).lean().exec();
    return String((agent as { projectId?: unknown } | null)?.projectId || '').trim();
  }
}
