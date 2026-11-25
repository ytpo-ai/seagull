import api from './api';
import {
  Provider,
  ProviderType,
  OfficialPreset,
  TestProviderResult,
} from '../types';

// 后端返回的 Provider 文档使用 _id，这里统一归一化为 id
function normalizeProvider(raw: any): Provider {
  const id = String(raw._id ?? raw.id ?? '');
  return {
    ...raw,
    id,
    _id: raw._id,
    name: String(raw.name ?? ''),
    type: (raw.type as ProviderType) || 'openai-compatible',
    authType: raw.authType || 'api-key',
    baseUrl: String(raw.baseUrl ?? ''),
    ...(raw.endpoints === undefined ? {} : { endpoints: raw.endpoints }),
    apiKeyHint: String(raw.apiKeyHint ?? ''),
    status: raw.status || 'active',
    presetKey: raw.presetKey || undefined,
    supportedModels: Array.isArray(raw.supportedModels) ? raw.supportedModels : [],
  };
}

function normalizeProviderList(raw: any): Provider[] {
  // 兼容多种响应形态：数组直接返回；对象则取 data/items/list 字段
  if (Array.isArray(raw)) return raw.map(normalizeProvider);
  if (raw && typeof raw === 'object') {
    const list = raw.data ?? raw.items ?? raw.list ?? raw.records ?? raw.results ?? [];
    if (Array.isArray(list)) return list.map(normalizeProvider);
  }
  return [];
}

export interface CreateProviderDto {
  name: string;
  type: ProviderType;
  baseUrl: string;
  endpoints?: Record<string, { baseUrl: string }>;
  apiKey: string;
  supportedModels?: string[];
}

export interface CreateFromPresetDto {
  presetKey: string;
  apiKey: string;
  name?: string;
  baseUrl?: string;
  /** 编辑后的多协议端点（可选，缺省回退预设默认端点） */
  endpoints?: Record<string, { baseUrl: string }>;
  /** 编辑后的模型 id 列表（可选，缺省回退预设 provider 当前非废弃模型） */
  supportedModels?: string[];
}

export interface UpdateProviderDto {
  name?: string;
  type?: ProviderType;
  baseUrl?: string;
  endpoints?: Record<string, { baseUrl: string }>;
  apiKey?: string;
  supportedModels?: string[];
}

export interface TestProviderDto {
  modelId?: string;
  message?: string;
}

export interface ProviderPagedResponse {
  items: Provider[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ProviderListFilters {
  search?: string;
  status?: 'active' | 'disabled';
  sort?: 'name' | 'status' | 'createdAt' | 'updatedAt';
  order?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export const providerService = {
  // 渠道列表
  async list(): Promise<Provider[]> {
    const response = await api.get('/providers');
    return normalizeProviderList(response.data);
  },

  // 渠道列表（分页 / 搜索 / 筛选 / 排序）
  async listPaged(filters: ProviderListFilters = {}): Promise<ProviderPagedResponse> {
    const response = await api.get('/providers', { params: filters });
    const data = response.data;
    if (data && typeof data === 'object' && Array.isArray(data.items)) {
      return {
        items: data.items.map(normalizeProvider),
        total: Number(data.total ?? data.items.length),
        page: Number(data.page ?? 1),
        pageSize: Number(data.pageSize ?? data.items.length),
        totalPages: Number(data.totalPages ?? 1),
      };
    }
    return { items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 };
  },

  // 活跃渠道列表（供 Agent 配置选择）
  async listActive(): Promise<Provider[]> {
    const response = await api.get('/providers/active');
    return normalizeProviderList(response.data);
  },

  // 渠道详情
  async get(id: string): Promise<Provider> {
    const response = await api.get(`/providers/${id}`);
    return normalizeProvider(response.data);
  },

  // 创建自定义渠道
  async create(dto: CreateProviderDto): Promise<Provider> {
    const response = await api.post('/providers', dto);
    return normalizeProvider(response.data);
  },

  // 从官方预设创建
  async createFromPreset(dto: CreateFromPresetDto): Promise<Provider> {
    const response = await api.post('/providers/from-preset', dto);
    return normalizeProvider(response.data);
  },

  // 更新渠道
  async update(id: string, dto: UpdateProviderDto): Promise<Provider> {
    const response = await api.patch(`/providers/${id}`, dto);
    return normalizeProvider(response.data);
  },

  // 禁用渠道
  async disable(id: string): Promise<Provider> {
    const response = await api.post(`/providers/${id}/disable`);
    return normalizeProvider(response.data);
  },

  // 启用渠道
  async enable(id: string): Promise<Provider> {
    const response = await api.post(`/providers/${id}/enable`);
    return normalizeProvider(response.data);
  },

  // 解绑官方预设（渠道转为自定义，模型列表保留）
  async unbindPreset(id: string): Promise<Provider> {
    const response = await api.post(`/providers/${id}/unbind-preset`);
    return normalizeProvider(response.data);
  },

  // 删除渠道
  async remove(id: string): Promise<void> {
    await api.delete(`/providers/${id}`);
  },

  // 获取官方预设列表
  async getPresets(): Promise<OfficialPreset[]> {
    const response = await api.get('/providers/presets');
    const data = response.data;
    return Array.isArray(data) ? data : [];
  },

  // 解析渠道所属预设的「非废弃」模型（同步最新模型）
  async resolveModels(id: string): Promise<{
    presetKey: string;
    presetLabel: string;
    supportedModels: string[];
    models: Array<{ id: string; name: string }>;
    modelCount: number;
  }> {
    const response = await api.get(`/providers/${id}/resolve-models`);
    return response.data;
  },

  // 连通性测试
  async test(id: string, dto: TestProviderDto = {}): Promise<TestProviderResult> {
    const response = await api.post(`/providers/${id}/test`, dto);
    return response.data;
  },
};
