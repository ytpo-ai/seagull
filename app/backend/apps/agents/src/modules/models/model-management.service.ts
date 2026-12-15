import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  BadRequestException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { ModelCapability, ProviderKind } from '@libs/contracts';
import { MODEL_CATEGORIES, getRecommendedModels } from '../../../../../src/config/models';
import { AIModel } from '../../../../../src/shared/types';
import { ModelRegistry, ModelRegistryDocument } from '../../schemas/model-registry.schema';
import { Provider, ProviderDocument } from '../../schemas/provider.schema';
import { ModelProviderWhitelist, ModelProviderWhitelistDocument } from '../../schemas/model-provider-whitelist.schema';
import { ModelPricingService, ModelCatalogEntry } from './model-pricing.service';
import { MODEL_FAMILIES, MODEL_PROVIDERS, buildModelId, resolveFamily, resolveProviderKind, resolveProviderName } from './model-taxonomy';

export interface ModelSettings {
  defaultTemperature: number;
  defaultMaxTokens: number;
  enableStreaming: boolean;
  autoSelectBestModel: boolean;
}

export interface FounderModelSelection {
  ceo: AIModel | null;
  cto: AIModel | null;
}

export interface AddModelResult {
  created: boolean;
  model: AIModel;
  message: string;
  duplicateBy?: 'id' | 'provider_model';
}

type ModelCost = {
  input?: number;
  output?: number;
  cache_read?: number;
  cache_write?: number;
  reasoning?: number;
};

type ModelPayload = AIModel & { cost?: ModelCost };

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class ModelManagementService implements OnModuleInit {
  private readonly logger = new Logger(ModelManagementService.name);
  private syncTimer?: NodeJS.Timeout;

  private settings: ModelSettings = {
    defaultTemperature: 0.7,
    defaultMaxTokens: 4096,
    enableStreaming: true,
    autoSelectBestModel: false,
  };

  private founderModels: FounderModelSelection = {
    ceo: null,
    cto: null,
  };

  constructor(
    @InjectModel(ModelRegistry.name)
    private readonly modelRegistryModel: Model<ModelRegistryDocument>,
    @InjectModel(Provider.name)
    private readonly providerModel: Model<ProviderDocument>,
    @InjectModel(ModelProviderWhitelist.name)
    private readonly whitelistModel: Model<ModelProviderWhitelistDocument>,
    private readonly modelPricingService: ModelPricingService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.syncCatalogToRegistry().catch((e) =>
      this.logger.warn(`Initial catalog sync failed: ${e instanceof Error ? e.message : 'unknown'}`),
    );
    // 一次性延迟同步：等待 pricing service 的远程刷新（异步）完成后再补一次
    setTimeout(() => {
      void this.syncCatalogToRegistry().catch((e) =>
        this.logger.warn(`Delayed catalog sync failed: ${e instanceof Error ? e.message : 'unknown'}`),
      );
    }, 10_000).unref();
    this.startPeriodicSync();
  }

  /** 把 models.dev 全量目录同步（upsert）到 agent_model_registry，并标记废弃模型。 */
  async syncCatalogToRegistry(): Promise<{ synced: number; deprecated: number }> {
    const entries = this.modelPricingService.listCatalog();
    if (entries.length === 0) {
      this.logger.log('Model catalog empty, skip registry sync');
      return { synced: 0, deprecated: 0 };
    }

    // id 字段有唯一索引；buildModelId 会把 provider/model 中的 `/`、`.` 等字符归一化成 `-`，
    // 可能让两个不同模型得到相同 id（如 aimlapi 下 google/gemini-3.8-flash 与 google-gemini-3.8-flash
    // 都映射为 aimlapi/google-gemini-3-8-flash）。冲突会触发 E11000 并中断整次同步，因此先读取已
    // 占用的 id，为冲突项追加确定性后缀，保证 id 全局唯一。
    const occupied = new Set(
      (await this.modelRegistryModel.distinct('id').exec()).map((id) => String(id)).filter(Boolean),
    );

    const ops: any[] = [];
    let deprecatedCount = 0;
    for (const entry of entries) {
      const provider = entry.provider;
      const model = entry.model;
      const deprecated = entry.status === 'deprecated';
      if (deprecated) deprecatedCount += 1;

      const family = resolveFamily(model);
      const setFields: Record<string, any> = {
        name: entry.name || model,
        deprecated,
        source: 'models.dev',
        family,
        capabilities: this.deriveCapabilities(entry),
        // models.dev 不提供 temperature，按「是否推理模型」写默认值：推理模型只接受 temperature=1，其余用 0.7
        temperature: entry.reasoning ? 1 : this.settings.defaultTemperature,
        // Kimi 推理模型（Moonshot）采样参数固定为 temperature=1 / top_p=0.95，否则上游返回 400
        ...(entry.reasoning && family === 'kimi' ? { topP: 0.95 } : {}),
      };
      if (entry.cost) setFields.cost = entry.cost;
      if (entry.contextLength !== undefined) setFields.contextLength = entry.contextLength;
      if (entry.maxOutputLength !== undefined) setFields.maxOutputLength = entry.maxOutputLength;
      if (entry.releaseDate) setFields.releaseDate = entry.releaseDate;

      const id = this.uniqueModelId(provider, model, occupied);

      ops.push({
        updateOne: {
          filter: { provider, model },
          update: {
            $set: setFields,
            $setOnInsert: { id, provider, model },
          },
          upsert: true,
        },
      });
    }

    const BATCH_SIZE = 500;
    let writeErrorCount = 0;
    for (let i = 0; i < ops.length; i += BATCH_SIZE) {
      try {
        await this.modelRegistryModel.bulkWrite(ops.slice(i, i + BATCH_SIZE), { ordered: false });
      } catch (error) {
        // ordered:false 下 driver 仍会在存在写错误时抛出 MongoBulkWriteError，但该批内其余
        // op 已尽力执行；记录失败数并继续，避免单个冲突中止全量同步。
        const writeErrors = (error as { result?: { writeErrors?: unknown[] } }).result?.writeErrors;
        const failed = writeErrors?.length ?? 0;
        writeErrorCount += failed;
        this.logger.warn(
          `Catalog sync batch #${Math.floor(i / BATCH_SIZE)} had ${failed} write errors: ${
            error instanceof Error ? error.message : 'unknown'
          }`,
        );
      }
    }

    this.logger.log(
      `Synced model catalog to registry records=${entries.length} deprecated=${deprecatedCount} writeErrors=${writeErrorCount}`,
    );
    return { synced: entries.length, deprecated: deprecatedCount };
  }

  /**
   * 为目录同步生成全局唯一 id：以 buildModelId 为基础，若已被占用则追加基于 provider:model
   * 的确定性短哈希，保证重复同步得到稳定且不冲突的 id。
   */
  private uniqueModelId(provider: string, model: string, occupied: Set<string>): string {
    const base = buildModelId(provider, model);
    if (!occupied.has(base)) {
      occupied.add(base);
      return base;
    }

    const raw = `${provider}:${model}`;
    let candidate = `${base}-${this.shortHash(raw)}`;
    while (occupied.has(candidate)) {
      candidate = `${base}-${this.shortHash(raw + candidate)}`;
    }
    occupied.add(candidate);
    return candidate;
  }

  /** FNV-1a 32-bit 哈希，仅用于为冲突 id 生成稳定、确定性的后缀。 */
  private shortHash(input: string): string {
    let hash = 0x811c9dc5;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(36);
  }

  private deriveCapabilities(entry: ModelCatalogEntry): ModelCapability[] {
    const caps: ModelCapability[] = [];
    const input = entry.inputModalities ?? [];
    const output = entry.outputModalities ?? [];
    if (output.includes('text') || input.includes('text')) caps.push('chat');
    if (input.includes('image') || input.includes('video')) caps.push('vision');
    if (output.includes('image')) caps.push('image_gen');
    if (entry.reasoning) caps.push('reasoning');
    if (/(code|coder|codex|devstral)/i.test(`${entry.model} ${entry.name ?? ''}`)) caps.push('code');
    return caps;
  }

  private startPeriodicSync(): void {
    this.syncTimer = setInterval(() => {
      void this.syncCatalogToRegistry().catch((e) =>
        this.logger.warn(`Periodic catalog sync failed: ${e instanceof Error ? e.message : 'unknown'}`),
      );
    }, 60 * 60 * 1000);
    this.syncTimer.unref();
  }

  async getAvailableModels(): Promise<ModelPayload[]> {
    const docs = await this.modelRegistryModel.find().sort({ provider: 1, model: 1 }).lean().exec();
    const models = docs.map((item) => this.toAIModel(item));
    return this.enrichModelsWithPricing(models);
  }

  getModelCategories(): any {
    return MODEL_CATEGORIES;
  }

  /**
   * 返回模型库中全部「外部渠道」（models.dev 供应商键 = registry.provider）的去重清单，
   * 每个渠道附带模型数量、官方/第三方分类与友好名。供前端可搜索筛选使用。
   * 可选 `family`：仅返回该模型系列下存在模型的渠道（模型定义联动筛选）。
   */
  async listProviders(family?: string): Promise<Array<{ provider: string; name?: string; type: ProviderKind; count: number }>> {
    const pipeline: any[] = [];
    const normalizedFamily = String(family || '').trim().toLowerCase();
    if (normalizedFamily) {
      pipeline.push({ $match: { family: normalizedFamily } });
    }
    pipeline.push({ $group: { _id: '$provider', count: { $sum: 1 } } });
    pipeline.push({ $sort: { _id: 1 as const } });

    const rows = await this.modelRegistryModel
      .aggregate<{ _id: string; count: number }>(pipeline)
      .exec();

    return rows.map((row) => {
      const provider = String(row._id || '');
      const friendlyName = resolveProviderName(provider) || MODEL_CATEGORIES[provider]?.name;
      return {
        provider,
        ...(friendlyName ? { name: friendlyName } : {}),
        type: resolveProviderKind(provider),
        count: Number(row.count) || 0,
      };
    });
  }

  /** 返回模型系列清单（id + name + officialProvider），供前端系列筛选。 */
  listFamilies(): Array<{ id: string; name: string; officialProvider?: string }> {
    return MODEL_FAMILIES.map((f) => ({ id: f.id, name: f.name, officialProvider: f.officialProvider }));
  }

  /** 返回当前外部渠道白名单（providers 数组）。 */
  async getProviderWhitelist(): Promise<{ providers: string[] }> {
    const doc = await this.whitelistModel.findOne({ key: 'default' }).lean().exec();
    return { providers: this.normalizeWhitelistProviders(doc?.providers) };
  }

  /** 覆盖外部渠道白名单（去重 + 小写归一化后保存）。 */
  async setProviderWhitelist(providers: string[]): Promise<{ providers: string[] }> {
    const normalized = this.normalizeWhitelistProviders(providers);
    await this.whitelistModel
      .updateOne(
        { key: 'default' },
        { $set: { providers: normalized }, $setOnInsert: { key: 'default' } },
        { upsert: true },
      )
      .exec();
    return { providers: normalized };
  }

  private normalizeWhitelistProviders(providers?: string[]): string[] {
    return Array.from(
      new Set(
        (Array.isArray(providers) ? providers : [])
          .map((p) => String(p).trim().toLowerCase())
          .filter(Boolean),
      ),
    );
  }

  private async getWhitelistedProviders(): Promise<string[]> {
    return (await this.getProviderWhitelist()).providers;
  }

  /** 返回当前标记为废弃的模型（provider + model + name），供 bot 废弃提示使用。 */
  async getDeprecatedModels(): Promise<Array<{ provider: string; model: string; name: string }>> {
    const docs = await this.modelRegistryModel
      .find({ deprecated: true })
      .select({ provider: 1, model: 1, name: 1 })
      .lean()
      .exec();
    return docs.map((d) => ({
      provider: String(d.provider),
      model: String(d.model),
      name: String(d.name || ''),
    }));
  }

  /** 服务端分页/搜索模型（模型库现已全量同步 models.dev，量级大，需后端过滤）。 */
  async searchModels(params: {
    keyword?: string;
    provider?: string;
    family?: string;
    providerType?: ProviderKind;
    accessed?: boolean;
    internalChannelId?: string;
    deprecated?: boolean;
    whitelistedOnly?: boolean;
    page?: number;
    pageSize?: number;
    sort?: string;
    order?: 'asc' | 'desc';
  }): Promise<{ items: ModelPayload[]; total: number; page: number; pageSize: number }> {
    const query: Record<string, any> = {};

    const keyword = String(params.keyword || '').trim();
    if (keyword) {
      const regex = new RegExp(escapeRegExp(keyword), 'i');
      query.$or = [{ name: regex }, { model: regex }, { id: regex }, { provider: regex }, { family: regex }];
    }
    const providerConditions: Record<string, unknown>[] = [];
    if (params.provider) {
      providerConditions.push({ provider: this.normalizeProvider(params.provider) });
    } else if (params.providerType) {
      const kind: ProviderKind = params.providerType === 'official' ? 'official' : 'third-party';
      const keys = MODEL_PROVIDERS.filter((p) => p.type === kind).map((p) => p.key);
      providerConditions.push({ provider: { $in: keys } });
    }
    if (params.whitelistedOnly) {
      providerConditions.push({ provider: { $in: await this.getWhitelistedProviders() } });
    }
    if (providerConditions.length > 0) {
      query.$and = providerConditions;
    }
    if (params.family) {
      query.family = String(params.family).trim().toLowerCase();
    }
    if (params.deprecated !== undefined) {
      query.deprecated = Boolean(params.deprecated);
    }

    // 接入 / 内部渠道过滤（模型 id ∈ supportedModels 并集）
    const accessIds = await this.resolveAccessIds(params.accessed, params.internalChannelId);
    if (accessIds !== undefined) {
      query.id = { $in: accessIds };
    }

    const page = Math.max(1, Number(params.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(params.pageSize) || 20));

    const sortField = this.mapModelSortField(params.sort);
    const sortDir: 1 | -1 = params.order === 'asc' ? 1 : -1;
    const sortObj: Record<string, 1 | -1> = sortField ? { [sortField]: sortDir } : { provider: 1, model: 1 };

    const total = await this.modelRegistryModel.countDocuments(query).exec();
    const docs = await this.modelRegistryModel
      .find(query)
      .sort(sortObj)
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean()
      .exec();

    const items = await this.enrichModelsWithPricing(docs.map((d) => this.toAIModel(d)));
    return { items, total, page, pageSize };
  }

  /**
   * 解析「接入 / 内部渠道」过滤的模型 id 集合。
   * - internalChannelId：指定内部渠道的 supportedModels
   * - accessed=true：所有用户添加渠道（含 API Key）的 supportedModels 并集
   * 返回 undefined 表示不施加过滤。
   */
  private async resolveAccessIds(
    accessed?: boolean,
    internalChannelId?: string,
  ): Promise<string[] | undefined> {
    if (internalChannelId) {
      const provider = await this.providerModel
        .findOne({ id: internalChannelId })
        .select({ supportedModels: 1 })
        .lean()
        .exec();
      if (!provider) return [];
      return Array.isArray(provider.supportedModels) ? provider.supportedModels.map(String) : [];
    }
    if (accessed) {
      const ids = await this.providerModel
        .distinct('supportedModels', { apiKeyCiphertext: { $ne: '' } })
        .exec();
      return Array.from(new Set((ids || []).map(String)));
    }
    return undefined;
  }

  private mapModelSortField(sort?: string): string | null {
    switch (sort) {
      case 'name':
        return 'name';
      case 'provider':
        return 'provider';
      case 'input':
        return 'cost.input';
      case 'output':
        return 'cost.output';
      case 'cache_read':
        return 'cost.cache_read';
      case 'reasoning':
        return 'cost.reasoning';
      case 'maxTokens':
        return 'maxTokens';
      default:
        return null;
    }
  }

  /** 按 id 批量解析模型（用于前端选择器回显已选模型名，避免全量加载）。 */
  async getModelsByIds(ids: string[]): Promise<ModelPayload[]> {
    const normalized = Array.from(new Set((ids || []).map((x) => String(x).trim()).filter(Boolean)));
    if (normalized.length === 0) return [];
    const docs = await this.modelRegistryModel.find({ id: { $in: normalized } }).lean().exec();
    const items = await this.enrichModelsWithPricing(docs.map((d) => this.toAIModel(d)));
    const byId = new Map(items.map((m) => [m.id, m]));
    return normalized.map((id) => byId.get(id)).filter((m): m is ModelPayload => Boolean(m));
  }

  getRecommendedModels(): AIModel[] {
    return getRecommendedModels();
  }

  async getModelsByProvider(provider: string): Promise<ModelPayload[]> {
    const normalizedProvider = this.normalizeProvider(provider);
    const docs = await this.modelRegistryModel
      .find({ provider: normalizedProvider })
      .sort({ model: 1 })
      .lean()
      .exec();
    const models = docs.map((item) => this.toAIModel(item));
    return this.enrichModelsWithPricing(models);
  }

  async createModel(modelData: Omit<ModelPayload, 'id'> & { id?: string }): Promise<ModelPayload> {
    const result = await this.addModelToSystem(modelData);
    if (!result.created) {
      if (result.duplicateBy === 'id') {
        throw new ConflictException(`Model with ID ${result.model.id} already exists`);
      }
      throw new ConflictException(
        `Model ${result.model.provider}/${result.model.model} already exists (id=${result.model.id})`,
      );
    }

    return result.model;
  }

  async addModelToSystem(modelData: Omit<ModelPayload, 'id'> & { id?: string }): Promise<AddModelResult> {
    const { id, ...modelWithoutId } = modelData;
    const normalizedProvider = this.normalizeProvider(modelWithoutId.provider);
    const normalizedModel = String(modelWithoutId.model || '').trim().toLowerCase();
    const normalizedName = String(modelWithoutId.name || normalizedModel || id || 'Custom Model').trim();
    const normalizedDescription = this.normalizeOptionalText(modelWithoutId.description);
    const normalizedAvailability = this.normalizeOptionalText(modelWithoutId.availability);
    const deprecated = Boolean(modelWithoutId.deprecated);

    if (!normalizedProvider || !normalizedModel) {
      throw new BadRequestException('provider and model are required');
    }

    const generatedId = buildModelId(normalizedProvider, normalizedModel);
    const modelId = (id || generatedId || uuidv4()).trim();

    const existingModel = await this.modelRegistryModel.findOne({ id: modelId }).lean().exec();
    if (existingModel) {
      return {
        created: false,
        model: this.toAIModel(existingModel),
        message: `Model with ID ${modelId} already exists`,
        duplicateBy: 'id',
      };
    }

    const existingByProviderModel = await this.modelRegistryModel
      .findOne({ provider: normalizedProvider, model: normalizedModel })
      .lean()
      .exec();

    if (existingByProviderModel) {
      return {
        created: false,
        model: this.toAIModel(existingByProviderModel),
        message: `Model ${normalizedProvider}/${normalizedModel} already exists`,
        duplicateBy: 'provider_model',
      };
    }

    const payload: ModelPayload = {
      name: normalizedName,
      description: normalizedDescription,
      availability: normalizedAvailability,
      deprecated,
      provider: normalizedProvider as AIModel['provider'],
      model: normalizedModel,
      id: modelId,
      maxTokens: modelWithoutId.maxTokens,
      temperature: modelWithoutId.temperature,
      topP: modelWithoutId.topP,
      cost: this.normalizeCost(modelWithoutId.cost),
      reasoning: this.normalizeReasoning(modelWithoutId.reasoning),
    };

    try {
      const created = await this.modelRegistryModel.create(payload);
      const newModel = this.toAIModel(created.toObject());
      this.logger.log(`Created new model: ${newModel.name} (${newModel.id})`);

      return {
        created: true,
        model: newModel,
        message: `Model ${newModel.name} added successfully`,
      };
    } catch (error) {
      if (this.isDuplicateKeyError(error)) {
        const byId = await this.modelRegistryModel.findOne({ id: modelId }).lean().exec();
        if (byId) {
          return {
            created: false,
            model: this.toAIModel(byId),
            message: `Model with ID ${modelId} already exists`,
            duplicateBy: 'id',
          };
        }

        const byProviderModel = await this.modelRegistryModel
          .findOne({ provider: normalizedProvider, model: normalizedModel })
          .lean()
          .exec();
        if (byProviderModel) {
          return {
            created: false,
            model: this.toAIModel(byProviderModel),
            message: `Model ${normalizedProvider}/${normalizedModel} already exists`,
            duplicateBy: 'provider_model',
          };
        }
      }

      throw error;
    }
  }

  async updateModel(modelId: string, updates: Partial<ModelPayload>): Promise<ModelPayload> {
    const existing = await this.modelRegistryModel.findOne({ id: modelId }).lean().exec();
    if (!existing) {
      throw new NotFoundException(`Model with ID ${modelId} not found`);
    }

    const { id, ...updateData } = updates;

    const normalizedUpdateData: Partial<ModelPayload> = {
      ...updateData,
      provider: updateData.provider ? (this.normalizeProvider(updateData.provider) as AIModel['provider']) : undefined,
      model: updateData.model ? String(updateData.model).trim().toLowerCase() : undefined,
      name: updateData.name?.trim(),
      description: updateData.description === undefined ? undefined : this.normalizeOptionalText(updateData.description),
      availability: updateData.availability === undefined ? undefined : this.normalizeOptionalText(updateData.availability),
      deprecated: updateData.deprecated === undefined ? undefined : Boolean(updateData.deprecated),
      cost: updateData.cost === undefined ? undefined : this.normalizeCost(updateData.cost),
      reasoning:
        updateData.reasoning === undefined
          ? undefined
          : this.normalizeReasoning(updateData.reasoning),
    };

    if (normalizedUpdateData.provider || normalizedUpdateData.model) {
      const candidateProvider = String(normalizedUpdateData.provider || existing.provider);
      const candidateModel = String(normalizedUpdateData.model || existing.model);
      const conflict = await this.modelRegistryModel
        .findOne({ provider: candidateProvider, model: candidateModel, id: { $ne: modelId } })
        .lean()
        .exec();
      if (conflict) {
        throw new ConflictException(
          `Model ${candidateProvider}/${candidateModel} already exists (id=${String(conflict.id)})`,
        );
      }
    }

    await this.modelRegistryModel.updateOne({ id: modelId }, { $set: normalizedUpdateData }).exec();
    const updated = await this.modelRegistryModel.findOne({ id: modelId }).lean().exec();
    if (!updated) {
      throw new NotFoundException(`Model with ID ${modelId} not found`);
    }

    this.logger.log(`Updated model: ${modelId}`);
    return this.toAIModel(updated);
  }

  async deleteModel(modelId: string): Promise<{ success: boolean; message: string }> {
    const deleted = await this.modelRegistryModel.findOneAndDelete({ id: modelId }).lean().exec();
    if (!deleted) {
      throw new NotFoundException(`Model with ID ${modelId} not found`);
    }

    this.logger.log(`Deleted model: ${modelId}`);

    return {
      success: true,
      message: `Model ${modelId} deleted successfully`,
    };
  }

  async deleteModelByProviderAndModel(
    provider: string,
    model: string,
  ): Promise<{ success: boolean; message: string; id: string }> {
    const normalizedProvider = this.normalizeProvider(provider);
    const normalizedModel = String(model || '').trim().toLowerCase();

    const removed = await this.modelRegistryModel
      .findOneAndDelete({ provider: normalizedProvider, model: normalizedModel })
      .lean()
      .exec();

    if (!removed) {
      throw new NotFoundException(`Model ${normalizedProvider}/${normalizedModel} not found`);
    }

    this.logger.log(`Deleted model by provider/model: ${normalizedProvider}/${normalizedModel} (id=${removed.id})`);

    return {
      success: true,
      message: `Model ${normalizedProvider}/${normalizedModel} deleted successfully`,
      id: removed.id,
    };
  }

  getModelSettings(): ModelSettings {
    return this.settings;
  }

  updateModelSettings(settings: Partial<ModelSettings>): ModelSettings {
    this.settings = { ...this.settings, ...settings };
    return this.settings;
  }

  async selectModelForFounder(
    founderType: 'ceo' | 'cto',
    modelId: string,
  ): Promise<{ success: boolean; message: string; model?: AIModel }> {
    const model = await this.getModelById(modelId);
    if (!model) {
      return {
        success: false,
        message: `Model with ID ${modelId} not found`,
      };
    }

    this.founderModels[founderType] = model;

    return {
      success: true,
      message: `${founderType.toUpperCase()} model updated successfully`,
      model,
    };
  }

  getFounderModels(): FounderModelSelection {
    return this.founderModels;
  }

  async getModelById(modelId: string): Promise<ModelPayload | undefined> {
    const model = await this.modelRegistryModel.findOne({ id: modelId }).lean().exec();
    return model ? this.toAIModel(model) : undefined;
  }

  private normalizeProvider(provider: string): string {
    const value = String(provider || '').trim().toLowerCase();
    if (value === 'kimi' || value === 'moonshot') return 'moonshotai';
    if (value === 'claude') return 'anthropic';
    if (value === 'zhipu') return 'zhipuai';
    return value;
  }

  private toAIModel(doc: Partial<ModelRegistry>): ModelPayload {
    return {
      id: String(doc.id || ''),
      name: String(doc.name || ''),
      description: this.normalizeOptionalText(doc.description),
      availability: this.normalizeOptionalText(doc.availability),
      deprecated: Boolean(doc.deprecated),
      provider: this.normalizeProvider(String(doc.provider || 'custom')) as AIModel['provider'],
      model: String(doc.model || ''),
      family: doc.family ? String(doc.family) : undefined,
      maxTokens: Number(doc.maxTokens || this.settings.defaultMaxTokens),
      temperature: Number(doc.temperature ?? this.settings.defaultTemperature),
      topP: Number(doc.topP ?? 1),
      cost: this.normalizeCost(doc.cost),
      reasoning: this.normalizeReasoning(doc.reasoning),
    };
  }

  private normalizeCost(cost?: ModelCost): ModelCost | undefined {
    if (!cost || typeof cost !== 'object') {
      return undefined;
    }

    const normalized: ModelCost = {};
    const input = Number(cost.input);
    const output = Number(cost.output);
    const cacheRead = Number(cost.cache_read);
    const cacheWrite = Number(cost.cache_write);
    const reasoning = Number(cost.reasoning);

    if (Number.isFinite(input)) normalized.input = input;
    if (Number.isFinite(output)) normalized.output = output;
    if (Number.isFinite(cacheRead)) normalized.cache_read = cacheRead;
    if (Number.isFinite(cacheWrite)) normalized.cache_write = cacheWrite;
    if (Number.isFinite(reasoning)) normalized.reasoning = reasoning;

    return Object.keys(normalized).length > 0 ? normalized : undefined;
  }

  private normalizeReasoning(reasoning?: AIModel['reasoning']): AIModel['reasoning'] | undefined {
    if (!reasoning) {
      return undefined;
    }

    const enabled = Boolean(reasoning.enabled);
    const effortValue = String(reasoning.effort || '').trim().toLowerCase();
    const verbosityValue = String(reasoning.verbosity || '').trim().toLowerCase();

    const validEfforts = new Set(['none', 'minimal', 'low', 'medium', 'high', 'xhigh']);
    const validVerbosity = new Set(['low', 'medium', 'high']);

    return {
      enabled,
      ...(validEfforts.has(effortValue) ? { effort: effortValue as NonNullable<AIModel['reasoning']>['effort'] } : {}),
      ...(validVerbosity.has(verbosityValue)
        ? { verbosity: verbosityValue as NonNullable<AIModel['reasoning']>['verbosity'] }
        : {}),
    };
  }

  private isDuplicateKeyError(error: unknown): boolean {
    const err = error as { code?: number };
    return Number(err?.code) === 11000;
  }

  private async enrichModelsWithPricing(models: ModelPayload[]): Promise<ModelPayload[]> {
    const enriched: ModelPayload[] = [];
    for (const model of models) {
      if (model.cost && (Number.isFinite(model.cost.input) || Number.isFinite(model.cost.output))) {
        enriched.push(model);
        continue;
      }
      const pricing = await this.modelPricingService.getPricing(model.provider, model.model);
      if (pricing) {
        enriched.push({ ...model, cost: pricing });
      } else {
        enriched.push(model);
      }
    }
    return enriched;
  }

  private normalizeOptionalText(value?: string): string | undefined {
    const normalized = String(value || '').trim();
    return normalized.length > 0 ? normalized : undefined;
  }
}
