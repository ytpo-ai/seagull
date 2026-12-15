import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ProviderEndpoints } from '@libs/contracts';
import { Model } from 'mongoose';
import { Provider, ProviderDocument } from '../../schemas/provider.schema';
import { ModelRegistry, ModelRegistryDocument } from '../../schemas/model-registry.schema';
import { EncryptionUtil } from '../../../../../src/shared/utils/encryption.util';
import { ProxyService } from '../proxy/proxy.service';

const TEST_CONNECTION_TIMEOUT_MS = 15000;

/**
 * 用户手动添加渠道的过滤条件：排除 seed 内置占位渠道。
 * seed 占位渠道无 API Key（apiKeyCiphertext 为空字符串）；用户手动添加（手动/预设）必有加密 Key。
 */
const USER_ADDED_PROVIDER_FILTER: Record<string, unknown> = { apiKeyCiphertext: { $ne: '' } };

@Injectable()
export class ProvidersService {
  constructor(
    @InjectModel(Provider.name)
    private readonly providerModel: Model<ProviderDocument>,
    @InjectModel(ModelRegistry.name)
    private readonly modelRegistryModel: Model<ModelRegistryDocument>,
    private readonly proxyService: ProxyService,
  ) {}

  /**
   * 查询所有渠道列表（仅用户手动添加，排除 seed 内置占位渠道）
   * 返回脱敏数据（不含 apiKeyCiphertext，仅含 apiKeyHint）
   */
  async list(): Promise<ProviderDocument[]> {
    return this.providerModel
      .find(USER_ADDED_PROVIDER_FILTER)
      .select('-apiKeyCiphertext')
      .sort({ createdAt: -1 })
      .exec();
  }

  /**
   * 分页查询渠道列表（搜索 / 状态筛选 / 排序）
   */
  async listPaged(input: {
    search?: string;
    status?: 'active' | 'disabled';
    sort?: 'name' | 'status' | 'createdAt' | 'updatedAt';
    order?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }): Promise<{
    items: ProviderDocument[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  }> {
    const query = this.buildListQuery(input);
    const page = Math.max(1, Number(input.page || 1));
    const pageSize = Math.max(1, Math.min(100, Number(input.pageSize || 10)));
    const skip = (page - 1) * pageSize;

    const [items, total] = await Promise.all([
      this.providerModel
        .find(query)
        .select('-apiKeyCiphertext')
        .sort(this.buildListSort(input))
        .skip(skip)
        .limit(pageSize)
        .exec(),
      this.providerModel.countDocuments(query).exec(),
    ]);

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  /**
   * 按 ID 查询渠道详情
   */
  async get(id: string): Promise<ProviderDocument> {
    const provider = await this.providerModel
      .findOne({ id })
      .select('-apiKeyCiphertext')
      .exec();
    if (!provider) throw new NotFoundException(`渠道 ${id} 不存在`);
    return provider;
  }

  /**
   * 按 presetKey 查找已开通的预设渠道
   */
  async findByPresetKey(presetKey: string): Promise<ProviderDocument | null> {
    return this.providerModel.findOne({ presetKey }).exec();
  }

  /**
   * 创建自定义渠道
   */
  async create(input: {
    name: string;
    type: string;
    baseUrl: string;
    endpoints?: ProviderEndpoints;
    apiKey: string;
    supportedModels?: string[];
  }): Promise<ProviderDocument> {
    // 检查名称唯一性
    const existing = await this.providerModel.findOne({ name: input.name }).exec();
    if (existing) throw new ConflictException(`渠道名称 "${input.name}" 已存在`);

    const apiKeyCiphertext = EncryptionUtil.encrypt(input.apiKey);
    const apiKeyHint = this.buildKeyHint(input.apiKey);

    const provider = new this.providerModel({
      name: input.name,
      type: input.type,
      authType: 'api-key',
      baseUrl: input.baseUrl,
      endpoints: input.endpoints,
      apiKeyCiphertext,
      apiKeyHint,
      status: 'active',
      supportedModels: input.supportedModels || [],
    });

    const saved = await provider.save();
    return this.get(saved.id);
  }

  /**
   * 从官方预设创建渠道（一键开通）
   */
  async createFromPreset(input: {
    presetKey: string;
    apiKey: string;
    name?: string;
    defaultName?: string;
    type?: string;
    baseUrl?: string;
    endpoints?: ProviderEndpoints;
    supportedModels: string[];
  }): Promise<ProviderDocument> {
    const apiKeyCiphertext = EncryptionUtil.encrypt(input.apiKey);
    const apiKeyHint = this.buildKeyHint(input.apiKey);

    // 显式指定名称时校验唯一性；未指定时按默认名自动去重（追加后缀）
    const explicitName = input.name?.trim();
    let name: string;
    if (explicitName) {
      const existing = await this.providerModel.findOne({ name: explicitName }).exec();
      if (existing) throw new ConflictException(`渠道名称 "${explicitName}" 已存在`);
      name = explicitName;
    } else {
      name = await this.resolveUniqueName(input.defaultName || input.presetKey);
    }

    const provider = new this.providerModel({
      name,
      type: input.type || 'openai-compatible',
      authType: 'api-key',
      baseUrl: input.baseUrl,
      endpoints: input.endpoints,
      apiKeyCiphertext,
      apiKeyHint,
      status: 'active',
      presetKey: input.presetKey,
      supportedModels: input.supportedModels,
    });

    const saved = await provider.save();
    return this.get(saved.id);
  }

  /**
   * 更新渠道信息
   */
  async update(
    id: string,
    input: {
      name?: string;
      type?: string;
      baseUrl?: string;
      endpoints?: ProviderEndpoints;
      apiKey?: string;
      supportedModels?: string[];
    },
  ): Promise<ProviderDocument> {
    const provider = await this.providerModel.findOne({ id }).exec();
    if (!provider) throw new NotFoundException(`渠道 ${id} 不存在`);

    if (input.name !== undefined) provider.name = input.name;
    if (input.type !== undefined) provider.type = input.type as Provider['type'];
    if (input.baseUrl !== undefined) provider.baseUrl = input.baseUrl;
    if (input.endpoints !== undefined) provider.endpoints = input.endpoints as Provider['endpoints'];
    if (input.apiKey !== undefined) {
      provider.apiKeyCiphertext = EncryptionUtil.encrypt(input.apiKey);
      provider.apiKeyHint = this.buildKeyHint(input.apiKey);
    }
    if (input.supportedModels !== undefined) provider.supportedModels = input.supportedModels;

    await provider.save();
    return this.get(id);
  }

  /**
   * 解绑官方预设：清除 presetKey，渠道转为「自定义」（模型列表保留，用户可手动管理）。
   */
  async unbindPreset(id: string): Promise<ProviderDocument> {
    const provider = await this.providerModel.findOne({ id }).exec();
    if (!provider) throw new NotFoundException(`渠道 ${id} 不存在`);
    await this.providerModel.updateOne({ id }, { $unset: { presetKey: 1 } }).exec();
    return this.get(id);
  }

  /**
   * 禁用渠道
   */
  async disable(id: string): Promise<ProviderDocument> {
    const provider = await this.providerModel.findOne({ id }).exec();
    if (!provider) throw new NotFoundException(`渠道 ${id} 不存在`);
    provider.status = 'disabled';
    await provider.save();
    return this.get(id);
  }

  /**
   * 启用渠道
   */
  async enable(id: string): Promise<ProviderDocument> {
    const provider = await this.providerModel.findOne({ id }).exec();
    if (!provider) throw new NotFoundException(`渠道 ${id} 不存在`);
    provider.status = 'active';
    await provider.save();
    return this.get(id);
  }

  /**
   * 删除渠道
   */
  async remove(id: string): Promise<void> {
    const result = await this.providerModel.findOneAndDelete({ id }).exec();
    if (!result) throw new NotFoundException(`渠道 ${id} 不存在`);
  }

  /**
   * 获取活跃渠道列表（供 Agent 配置选择使用）
   */
  async listActive(): Promise<ProviderDocument[]> {
    return this.providerModel
      .find({ status: 'active' })
      .select('id name type status supportedModels presetKey endpoints')
      .sort({ name: 1 })
      .exec();
  }

  /**
   * 某供应商当前「非废弃」模型（官方渠道模型跟随最新，从模型库解析）。
   */
  async getNonDeprecatedModelsByProvider(
    provider: string,
  ): Promise<Array<{ id: string; name: string; model: string; capabilities: string[] }>> {
    const normalizedProvider = String(provider || '').trim().toLowerCase();
    const docs = await this.modelRegistryModel
      .find({ provider: normalizedProvider, deprecated: false })
      .sort({ name: 1 })
      .lean()
      .exec();
    return docs.map((d) => ({
      id: String(d.id),
      name: String(d.name || ''),
      model: String(d.model || ''),
      capabilities: Array.isArray(d.capabilities) ? d.capabilities : [],
    }));
  }

  /**
   * 解密 API Key（内部使用，不对外暴露）
   */
  async getDecryptedApiKey(id: string): Promise<string> {
    const provider = await this.providerModel.findOne({ id }).exec();
    if (!provider) throw new NotFoundException(`渠道 ${id} 不存在`);
    return EncryptionUtil.decrypt(provider.apiKeyCiphertext);
  }

  /**
   * 获取完整 Provider（含加密 Key），供内部代理层使用
   */
  async getProviderWithKey(id: string): Promise<ProviderDocument | null> {
    return this.providerModel.findOne({ id }).exec();
  }

  /**
   * 连通性测试：真实请求上游，返回成功/失败及耗时
   */
  async testConnection(
    id: string,
    input: { modelId?: string; message?: string },
  ): Promise<{
    success: boolean;
    message: string;
    providerId: string;
    modelId?: string;
    model?: string;
    latencyMs?: number;
    tokens?: number;
  }> {
    const provider = await this.providerModel.findOne({ id }).exec();
    if (!provider) throw new NotFoundException(`渠道 ${id} 不存在`);

    const modelId = input.modelId || provider.supportedModels[0];
    if (!modelId) {
      return { success: false, message: '该渠道没有可用于测试的模型', providerId: id };
    }

    // 从模型库解析上游模型名（id 与上游 model 名可能不同）
    let modelDoc: ModelRegistryDocument | null = await this.modelRegistryModel
      .findOne({ id: modelId })
      .exec();
    if (!modelDoc) {
      modelDoc = {
        id: modelId,
        name: modelId,
        provider: provider.presetKey || 'custom',
        model: modelId,
        maxTokens: 16,
        temperature: 0.7,
        topP: 1,
      } as unknown as ModelRegistryDocument;
    }

    const startedAt = Date.now();
    try {
      const result = await this.withTimeout(
        this.proxyService.chat(
          modelDoc,
          provider,
          [{ role: 'user', content: input.message || 'ping' }],
          { maxTokens: 16 },
        ),
        TEST_CONNECTION_TIMEOUT_MS,
      );
      const latencyMs = Date.now() - startedAt;
      return {
        success: true,
        message: '连接成功',
        providerId: id,
        modelId,
        model: result.model,
        latencyMs,
        tokens: result.usage?.totalTokens,
      };
    } catch (error: unknown) {
      const latencyMs = Date.now() - startedAt;
      const rawMessage =
        error instanceof Error ? error.message : String(error || '测试失败');
      const message = rawMessage.length > 300 ? `${rawMessage.slice(0, 300)}...` : rawMessage;
      return { success: false, message, providerId: id, modelId, latencyMs };
    }
  }

  /**
   * 生成不冲突的渠道名称：基础名已存在则追加后缀（如 "DeepSeek 2"）
   */
  private async resolveUniqueName(baseName: string): Promise<string> {
    const existing = await this.providerModel.findOne({ name: baseName }).exec();
    if (!existing) return baseName;

    let suffix = 2;
    let candidate = `${baseName} ${suffix}`;
    while (await this.providerModel.findOne({ name: candidate }).exec()) {
      suffix += 1;
      candidate = `${baseName} ${suffix}`;
    }
    return candidate;
  }

  /**
   * 给 Promise 追加超时兜底
   */
  private withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`请求超时（${ms}ms）`)), ms);
      promise.then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    });
  }

  /**
   * 从 API Key 生成脱敏提示
   * e.g., "sk-proj-abc123...xyz789" → "sk-***z789"
   */
  private buildKeyHint(apiKey: string): string {
    if (!apiKey || apiKey.length < 8) return '***';
    const prefix = apiKey.substring(0, 3);
    const suffix = apiKey.substring(apiKey.length - 4);
    return `${prefix}***${suffix}`;
  }

  /**
   * 构建列表查询条件（仅用户手动添加的渠道 + search 匹配 name/baseUrl + status 精确筛选）
   */
  private buildListQuery(input: {
    search?: string;
    status?: 'active' | 'disabled';
  }): Record<string, unknown> {
    const conditions: Record<string, unknown>[] = [USER_ADDED_PROVIDER_FILTER];
    if (input.search?.trim()) {
      const escaped = this.escapeRegex(input.search.trim());
      const regex = new RegExp(escaped, 'i');
      conditions.push({ $or: [{ name: regex }, { baseUrl: regex }] });
    }
    if (input.status === 'active' || input.status === 'disabled') {
      conditions.push({ status: input.status });
    }
    if (conditions.length === 1) return conditions[0];
    return { $and: conditions };
  }

  /**
   * 列表排序字段白名单（默认 createdAt desc）
   */
  private buildListSort(input: {
    sort?: 'name' | 'status' | 'createdAt' | 'updatedAt';
    order?: 'asc' | 'desc';
  }): Record<string, 1 | -1> {
    const field = ['name', 'status', 'createdAt', 'updatedAt'].includes(input.sort ?? '')
      ? input.sort!
      : 'createdAt';
    return { [field]: input.order === 'asc' ? 1 : -1 };
  }

  /**
   * 转义正则特殊字符，避免搜索串注入
   */
  private escapeRegex(input: string): string {
    return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
