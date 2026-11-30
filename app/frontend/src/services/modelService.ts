import api from './api';
import { AIModel, ModelFamily, ModelProviderOption, ProviderKind } from '../types';

export const modelService = {
  // 获取所有可用模型
  async getAvailableModels(): Promise<AIModel[]> {
    const response = await api.get('/model-management/available');
    return response.data;
  },

  // 服务端分页/搜索模型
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
  }): Promise<{ items: AIModel[]; total: number; page: number; pageSize: number }> {
    const response = await api.get('/model-management/search', { params });
    return response.data;
  },

  // 按 id 批量解析模型（选择器回显）
  async getModelsByIds(ids: string[]): Promise<AIModel[]> {
    if (!ids.length) return [];
    const response = await api.get('/model-management/by-ids', { params: { ids: ids.join(',') } });
    return Array.isArray(response.data) ? response.data : [];
  },

  // 获取模型分类
  async getModelCategories(): Promise<Record<string, { name: string; color: string }>> {
    const response = await api.get('/model-management/categories');
    return response.data;
  },

  // 获取模型库全部外部渠道（去重 + 数量 + 官方/第三方分类 + 友好名）；可选按 family 过滤
  async getModelProviders(family?: string): Promise<ModelProviderOption[]> {
    const response = await api.get('/model-management/providers', { params: family ? { family } : undefined });
    return Array.isArray(response.data) ? response.data : [];
  },

  // 获取外部渠道白名单
  async getProviderWhitelist(): Promise<{ providers: string[] }> {
    const response = await api.get('/model-management/provider-whitelist');
    return response.data;
  },

  // 更新外部渠道白名单
  async setProviderWhitelist(providers: string[]): Promise<{ providers: string[] }> {
    const response = await api.put('/model-management/provider-whitelist', { providers });
    return response.data;
  },

  // 获取模型系列清单
  async getModelFamilies(): Promise<ModelFamily[]> {
    const response = await api.get('/model-management/families');
    return Array.isArray(response.data) ? response.data : [];
  },

  // 获取推荐模型
  async getRecommendedModels(): Promise<AIModel[]> {
    const response = await api.get('/model-management/recommended');
    return response.data;
  },

  // 获取已废弃模型列表（provider + model + name），供「bot 使用废弃模型」提示
  async getDeprecatedModels(): Promise<Array<{ provider: string; model: string; name: string }>> {
    const response = await api.get('/model-management/deprecated');
    return Array.isArray(response.data) ? response.data : [];
  },

  // 按提供商获取模型
  async getModelsByProvider(provider: string): Promise<AIModel[]> {
    const response = await api.get(`/model-management/by-provider/${provider}`);
    return response.data;
  },

  // 创建新模型
  async createModel(modelData: Omit<AIModel, 'id'>): Promise<AIModel> {
    const response = await api.post('/model-management/models', modelData);
    return response.data;
  },

  // 更新模型
  async updateModel(modelId: string, updates: Partial<AIModel>): Promise<AIModel> {
    const response = await api.put(`/model-management/models/${modelId}`, updates);
    return response.data;
  },

  // 删除模型
  async deleteModel(modelId: string): Promise<boolean> {
    await api.delete(`/model-management/models/${modelId}`);
    return true;
  },

  // 获取模型设置
  async getModelSettings(): Promise<any> {
    const response = await api.get('/model-management/settings');
    return response.data;
  },

  // 更新模型设置
  async updateModelSettings(settings: any): Promise<any> {
    const response = await api.put('/model-management/settings', settings);
    return response.data;
  },

  // 为创始人选择模型
  async selectModelForFounder(founderType: 'ceo' | 'cto', modelId: string): Promise<any> {
    const response = await api.post(`/model-management/select-for-founder/${founderType}`, { modelId });
    return response.data;
  },

  // 获取创始人模型
  async getFounderModels(): Promise<{ ceo: AIModel | null; cto: AIModel | null }> {
    const response = await api.get('/model-management/founder-models');
    return response.data;
  }
};