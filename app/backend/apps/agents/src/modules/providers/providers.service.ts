import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Provider, ProviderDocument } from '../../schemas/provider.schema';
import { EncryptionUtil } from '../../../../../src/shared/utils/encryption.util';

@Injectable()
export class ProvidersService {
  constructor(
    @InjectModel(Provider.name)
    private readonly providerModel: Model<ProviderDocument>,
  ) {}

  /**
   * 查询所有渠道列表
   * 返回脱敏数据（不含 apiKeyCiphertext，仅含 apiKeyHint）
   */
  async list(): Promise<ProviderDocument[]> {
    return this.providerModel
      .find()
      .select('-apiKeyCiphertext')
      .sort({ createdAt: -1 })
      .exec();
  }

  /**
   * 按 ID 查询渠道详情
   */
  async get(id: string): Promise<ProviderDocument> {
    const provider = await this.providerModel
      .findById(id)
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
      apiKeyCiphertext,
      apiKeyHint,
      status: 'active',
      supportedModels: input.supportedModels || [],
    });

    const saved = await provider.save();
    return this.get(saved._id.toString());
  }

  /**
   * 从官方预设创建渠道（一键开通）
   */
  async createFromPreset(input: {
    presetKey: string;
    apiKey: string;
    name?: string;
    baseUrl?: string;
    supportedModels: string[];
  }): Promise<ProviderDocument> {
    const apiKeyCiphertext = EncryptionUtil.encrypt(input.apiKey);
    const apiKeyHint = this.buildKeyHint(input.apiKey);

    const provider = new this.providerModel({
      name: input.name || input.presetKey,
      type: 'openai-compatible', // 可通过后续 format 参数细化
      authType: 'api-key',
      baseUrl: input.baseUrl,
      apiKeyCiphertext,
      apiKeyHint,
      status: 'active',
      presetKey: input.presetKey,
      supportedModels: input.supportedModels,
    });

    const saved = await provider.save();
    return this.get(saved._id.toString());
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
      apiKey?: string;
      supportedModels?: string[];
    },
  ): Promise<ProviderDocument> {
    const provider = await this.providerModel.findById(id).exec();
    if (!provider) throw new NotFoundException(`渠道 ${id} 不存在`);

    if (input.name !== undefined) provider.name = input.name;
    if (input.type !== undefined) provider.type = input.type as Provider['type'];
    if (input.baseUrl !== undefined) provider.baseUrl = input.baseUrl;
    if (input.apiKey !== undefined) {
      provider.apiKeyCiphertext = EncryptionUtil.encrypt(input.apiKey);
      provider.apiKeyHint = this.buildKeyHint(input.apiKey);
    }
    if (input.supportedModels !== undefined) provider.supportedModels = input.supportedModels;

    await provider.save();
    return this.get(id);
  }

  /**
   * 禁用渠道
   */
  async disable(id: string): Promise<ProviderDocument> {
    const provider = await this.providerModel.findById(id).exec();
    if (!provider) throw new NotFoundException(`渠道 ${id} 不存在`);
    provider.status = 'disabled';
    await provider.save();
    return this.get(id);
  }

  /**
   * 启用渠道
   */
  async enable(id: string): Promise<ProviderDocument> {
    const provider = await this.providerModel.findById(id).exec();
    if (!provider) throw new NotFoundException(`渠道 ${id} 不存在`);
    provider.status = 'active';
    await provider.save();
    return this.get(id);
  }

  /**
   * 删除渠道
   */
  async remove(id: string): Promise<void> {
    const result = await this.providerModel.findByIdAndDelete(id).exec();
    if (!result) throw new NotFoundException(`渠道 ${id} 不存在`);
  }

  /**
   * 获取活跃渠道列表（供 Agent 配置选择使用）
   */
  async listActive(): Promise<ProviderDocument[]> {
    return this.providerModel
      .find({ status: 'active' })
      .select('name type status supportedModels presetKey')
      .sort({ name: 1 })
      .exec();
  }

  /**
   * 解密 API Key（内部使用，不对外暴露）
   */
  async getDecryptedApiKey(id: string): Promise<string> {
    const provider = await this.providerModel.findById(id).exec();
    if (!provider) throw new NotFoundException(`渠道 ${id} 不存在`);
    return EncryptionUtil.decrypt(provider.apiKeyCiphertext);
  }

  /**
   * 获取完整 Provider（含加密 Key），供内部代理层使用
   */
  async getProviderWithKey(id: string): Promise<ProviderDocument | null> {
    return this.providerModel.findById(id).exec();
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
}