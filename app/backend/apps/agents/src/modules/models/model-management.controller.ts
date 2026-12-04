import { Controller, Get, Post, Put, Delete, Body, Param, Query } from '@nestjs/common';
import { ModelManagementService, ModelSettings, FounderModelSelection } from './model-management.service';
import { AIModel } from '../../../../../src/shared/types';

type ModelPayload = AIModel & {
  cost?: {
    input?: number;
    output?: number;
    cache_read?: number;
    cache_write?: number;
    reasoning?: number;
  };
};

@Controller('model-management')
export class ModelManagementController {
  constructor(private readonly modelManagementService: ModelManagementService) {}

  @Get('available')
  getAvailableModels() {
    return this.modelManagementService.getAvailableModels();
  }

  /** 手动触发 models.dev 目录 → 模型库全量同步（含废弃标记 + 价格）。 */
  @Post('sync')
  syncCatalog() {
    return this.modelManagementService.syncCatalogToRegistry();
  }

  /** 返回已标记废弃的模型列表，供前端「bot 使用废弃模型」提示。 */
  @Get('deprecated')
  getDeprecatedModels() {
    return this.modelManagementService.getDeprecatedModels();
  }

  /** 按 id 批量解析模型（前端选择器回显）。 */
  @Get('by-ids')
  getModelsByIds(@Query('ids') ids?: string) {
    const idList = String(ids || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return this.modelManagementService.getModelsByIds(idList);
  }

  /** 服务端分页/搜索模型（模型库量级大，需后端过滤）。 */
  @Get('search')
  searchModels(
    @Query('keyword') keyword?: string,
    @Query('provider') provider?: string,
    @Query('family') family?: string,
    @Query('providerType') providerType?: string,
    @Query('accessed') accessed?: string,
    @Query('internalChannelId') internalChannelId?: string,
    @Query('deprecated') deprecated?: string,
    @Query('whitelistedOnly') whitelistedOnly?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('sort') sort?: string,
    @Query('order') order?: string,
  ) {
    return this.modelManagementService.searchModels({
      keyword,
      provider,
      family,
      providerType:
        providerType === 'official' || providerType === 'third-party' ? providerType : undefined,
      accessed: accessed === undefined ? undefined : accessed === 'true',
      internalChannelId,
      deprecated: deprecated === undefined ? undefined : deprecated === 'true',
      whitelistedOnly: whitelistedOnly === 'true',
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      sort,
      order: order === 'asc' ? 'asc' : 'desc',
    });
  }

  @Get('categories')
  getModelCategories() {
    return this.modelManagementService.getModelCategories();
  }

  /** 返回模型系列清单（id + name + officialProvider），供前端系列筛选。 */
  @Get('families')
  listFamilies() {
    return this.modelManagementService.listFamilies();
  }

  /** 返回模型库全部「外部渠道」去重清单（provider + 数量 + 官方/第三方分类 + 友好名）。支持 family 过滤。 */
  @Get('providers')
  listProviders(@Query('family') family?: string) {
    return this.modelManagementService.listProviders(family);
  }

  /** 返回外部渠道白名单。 */
  @Get('provider-whitelist')
  getProviderWhitelist() {
    return this.modelManagementService.getProviderWhitelist();
  }

  /** 更新外部渠道白名单。 */
  @Put('provider-whitelist')
  setProviderWhitelist(@Body() body: { providers?: string[] }) {
    return this.modelManagementService.setProviderWhitelist(body?.providers ?? []);
  }

  @Get('recommended')
  getRecommendedModels() {
    return this.modelManagementService.getRecommendedModels();
  }

  @Get('by-provider/:provider')
  getModelsByProvider(@Param('provider') provider: string) {
    return this.modelManagementService.getModelsByProvider(provider);
  }

  @Post('models')
  createModel(@Body() modelData: Omit<ModelPayload, 'id'>) {
    return this.modelManagementService.createModel(modelData);
  }

  @Put('models/:id')
  updateModel(@Param('id') id: string, @Body() updates: Partial<ModelPayload>) {
    return this.modelManagementService.updateModel(id, updates);
  }

  /** 模型 id 形如 `{provider}/{model}`（含斜杠），单段 `:id` 无法匹配，按两段还原 id 后更新。 */
  @Put('models/:provider/:model')
  updateModelByProviderAndModel(
    @Param('provider') provider: string,
    @Param('model') model: string,
    @Body() updates: Partial<ModelPayload>,
  ) {
    return this.modelManagementService.updateModel(`${provider}/${model}`, updates);
  }

  @Delete('models/:id')
  deleteModel(@Param('id') id: string) {
    return this.modelManagementService.deleteModel(id);
  }

  /** 模型 id 形如 `{provider}/{model}`（含斜杠），单段 `:id` 无法匹配，按两段还原 id 后删除。 */
  @Delete('models/:provider/:model')
  deleteModelByProviderAndModel(@Param('provider') provider: string, @Param('model') model: string) {
    return this.modelManagementService.deleteModel(`${provider}/${model}`);
  }

  @Get('settings')
  getModelSettings(): ModelSettings {
    return this.modelManagementService.getModelSettings();
  }

  @Put('settings')
  updateModelSettings(@Body() settings: any): ModelSettings {
    return this.modelManagementService.updateModelSettings(settings);
  }

  @Post('select-for-founder/:founderType')
  selectModelForFounder(
    @Param('founderType') founderType: 'ceo' | 'cto',
    @Body() body: { modelId: string }
  ) {
    return this.modelManagementService.selectModelForFounder(founderType, body.modelId);
  }

  @Get('founder-models')
  getFounderModels(): FounderModelSelection {
    return this.modelManagementService.getFounderModels();
  }
}
