import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosRequestConfig } from 'axios';
import {
  MemoryCapability,
  MemoryHit,
  MemoryProvider,
  MemoryRecallRequest,
  MemoryRecord,
  MemoryScope,
  MemoryWriteRequest,
} from '../contracts/memory-provider.interface';

interface Mem0Config {
  apiUrl: string;
  apiKey: string;
  timeoutMs: number;
  maxRetries: number;
}

interface Mem0SearchResult {
  id: string;
  memory?: string;
  score?: number;
  score_details?: {
    semantic_score?: number;
    bm25_score?: number;
    entity_boost?: number;
    final_score?: number;
  };
}

interface Mem0SearchResponse {
  results?: Mem0SearchResult[];
}

/** team/org scope 落到 Mem0 metadata filter 的键（self 走 user_id，见 scopeToFilter） */
const SCOPE_METADATA_KEY: Record<'team' | 'org', string> = {
  team: 'metadata.project_id',
  org: 'metadata.org_id',
};

/**
 * Mem0 HTTP adapter（D-013：独立 Python 服务 + HTTP，对接 mem0 v2.2.1 REST API）。
 *
 * v2.2.1 端点：POST /memories、POST /search（参数 top_k）、DELETE /memories/{id}、GET /health。
 * 契约（写进单测）：
 * 1. recall 的 filter 必含 scope（防跨租户泄漏，§7.2）。
 * 2. recall 用 explain=true 拿可解释 scoreDetail（Mem0 explain=True 教训）。
 * 3. write 幂等（attemptId 透传到 Mem0 metadata，配合 Mem0 内容 hash 去重）。
 * 4. 无 temporal / audit 能力（§7.1）。
 */
@Injectable()
export class Mem0Provider implements MemoryProvider {
  readonly id = 'mem0';
  readonly capabilities: ReadonlyArray<MemoryCapability> = ['vector', 'extract', 'team'];

  private readonly logger = new Logger(Mem0Provider.name);
  private readonly cfg: Mem0Config;

  constructor(configService: ConfigService) {
    const raw = (configService.get('memory.mem0') || {}) as Partial<Mem0Config>;
    this.cfg = {
      apiUrl: String(raw.apiUrl || 'http://localhost:8080').replace(/\/+$/, ''),
      apiKey: String(raw.apiKey || ''),
      timeoutMs: Number(raw.timeoutMs || 800),
      maxRetries: Number(raw.maxRetries || 3),
    };
  }

  async health(): Promise<{ ok: boolean; detail?: string }> {
    try {
      await this.request('GET', '/health', { timeoutMs: this.cfg.timeoutMs });
      return { ok: true };
    } catch (error) {
      return { ok: false, detail: `Mem0 health check failed at ${this.cfg.apiUrl}: ${this.errMsg(error)}` };
    }
  }

  async recall(req: MemoryRecallRequest): Promise<MemoryHit[]> {
    const filters = this.buildFilters(req.scopes);
    const body = {
      query: req.query,
      user_id: req.agentId,
      filters,
      top_k: Math.max(1, req.topK),
      explain: true,
    };
    const data = await this.request<Mem0SearchResponse>('POST', '/search', {
      data: body,
      timeoutMs: this.cfg.timeoutMs,
    });
    return this.mapHits(data, req);
  }

  async write(req: MemoryWriteRequest): Promise<{ accepted: number; eventId?: string; memoryIds?: string[] }> {
    const contents = req.contents || [];
    const memoryIds: string[] = [];
    let accepted = 0;
    for (let i = 0; i < req.records.length; i++) {
      const record = req.records[i];
      const content = String(contents[i] || '').trim();
      if (!content) continue;

      const body = {
        messages: [{ role: 'user', content }],
        user_id: record.agentId,
        agent_id: record.agentId,
        metadata: {
          scope_type: record.scope.type,
          scope_id: record.scope.id,
          tier: record.tier,
          kind: record.kind,
          attempt_id: req.attemptId,
        },
      };
      const created = await this.request<unknown>('POST', '/memories', {
        data: body,
        timeoutMs: this.cfg.timeoutMs,
      });
      memoryIds.push(...this.extractMemoryIds(created));
      accepted += 1;
    }
    return { accepted, eventId: req.attemptId, memoryIds };
  }

  async forget(req: { agentId: string; recordIds?: string[]; scope?: MemoryScope }): Promise<void> {
    if (!req.recordIds?.length) return;
    for (const memoryId of req.recordIds) {
      try {
        await this.request('DELETE', `/memories/${memoryId}`, { timeoutMs: this.cfg.timeoutMs });
      } catch (error) {
        this.logger.warn(`Mem0 forget failed: memoryId=${memoryId} reason=${this.errMsg(error)}`);
      }
    }
  }

  /** B6 记忆随行打包：按 memoryRefId 逐条拉取内容快照，单条失败标记不毁整包（S2 引用失效救援） */
  async fetchContents(
    memoryRefIds: string[],
  ): Promise<Array<{ memoryRefId: string; content?: string; error?: string }>> {
    const uniqueIds = [...new Set((memoryRefIds || []).filter(Boolean))];
    const results: Array<{ memoryRefId: string; content?: string; error?: string }> = [];
    for (const memoryId of uniqueIds) {
      try {
        const data = await this.request<unknown>('GET', `/memories/${memoryId}`, { timeoutMs: this.cfg.timeoutMs });
        const content = this.extractMemoryContent(data);
        if (content !== undefined) {
          results.push({ memoryRefId: memoryId, content });
        } else {
          results.push({ memoryRefId: memoryId, error: `empty content for memory ${memoryId}` });
        }
      } catch (error) {
        results.push({ memoryRefId: memoryId, error: this.errMsg(error) });
      }
    }
    return results;
  }

  // ── 私有 ──

  private buildFilters(scopes: MemoryScope[]): Record<string, unknown> {
    // CRITICAL（§7.2）：scope 必须强制放 filter，否则跨租户泄漏
    if (!scopes?.length) {
      throw new Error('Mem0 recall requires at least one scope (scope must be forced into filters)');
    }
    const scopeFilters = scopes.map((scope) => this.scopeToFilter(scope));
    if (scopeFilters.length === 1) return scopeFilters[0];
    return { OR: scopeFilters };
  }

  private scopeToFilter(scope: MemoryScope): Record<string, unknown> {
    if (scope.type === 'self') {
      // self scope 的归属主键即 agentId
      return { user_id: scope.id };
    }
    return { [SCOPE_METADATA_KEY[scope.type]]: scope.id };
  }

  private mapHits(data: Mem0SearchResponse, req: MemoryRecallRequest): MemoryHit[] {
    const results = Array.isArray(data?.results) ? data.results : [];
    const scope = req.scopes[0];
    const tier = req.tiers[0] || 'semantic';
    const kind = req.filters?.kinds?.[0] || 'fact';
    return results.map((item) => ({
      record: {
        id: item.id,
        agentId: req.agentId,
        memoryRefId: item.id,
        scope,
        tier,
        kind,
        evaluation: { importance: 0, outcomeScore: 0, accessCount: 0 },
        provenance: { source: 'run', provider: 'mem0' },
        status: 'active',
        tags: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as MemoryRecord,
      score: Number(item.score || 0),
      scoreDetail: this.mapScoreDetail(item),
      providerId: 'mem0',
      content: item.memory,
    }) as MemoryHit);
  }

  private mapScoreDetail(item: Mem0SearchResult): MemoryHit['scoreDetail'] {
    const detail: NonNullable<MemoryHit['scoreDetail']> = {};
    // v2.2.1 explain=true 返回 score_details.semantic_score（向量余弦），否则回退 combined score
    const semantic = Number(item.score_details?.semantic_score);
    const score = Number(item.score);
    const cosine = Number.isFinite(semantic) ? semantic : score;
    if (Number.isFinite(cosine)) detail.cosine = cosine;
    return detail;
  }

  private extractMemoryIds(created: unknown): string[] {
    // v2.2.1 add 返回 { results: [{ id, ... }] }
    const results = (created as { results?: unknown })?.results;
    const list = Array.isArray(results) ? results : Array.isArray(created) ? created : [];
    return list.map((item) => String((item as { id?: unknown })?.id || '')).filter(Boolean);
  }

  private extractMemoryContent(data: unknown): string | undefined {
    if (!data) return undefined;
    const obj = data as { memory?: unknown };
    if (typeof obj.memory === 'string') return obj.memory;
    // 兼容 { results: [{ memory }] } 形态
    const results = (data as { results?: unknown })?.results;
    if (Array.isArray(results)) {
      for (const item of results) {
        const memory = (item as { memory?: unknown })?.memory;
        if (typeof memory === 'string') return memory;
      }
    }
    return undefined;
  }

  private async request<T>(method: string, path: string, options?: { data?: unknown; timeoutMs?: number }): Promise<T> {
    const cfg: AxiosRequestConfig = {
      method,
      baseURL: this.cfg.apiUrl,
      url: path,
      data: options?.data,
      timeout: options?.timeoutMs ?? this.cfg.timeoutMs,
      headers: this.cfg.apiKey ? { Authorization: `Bearer ${this.cfg.apiKey}` } : {},
    };
    const response = await axios.request<T>(cfg);
    return response.data;
  }

  private errMsg(error: unknown): string {
    return error instanceof Error ? error.message : String(error || 'unknown');
  }
}
