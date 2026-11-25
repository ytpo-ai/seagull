import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ProvidersService } from './providers.service';
import { CreateProviderDto } from './dto/create-provider.dto';
import { CreateProviderFromPresetDto } from './dto/create-from-preset.dto';
import { UpdateProviderDto } from './dto/update-provider.dto';
import { TestProviderDto } from './dto/test-provider.dto';
import { OFFICIAL_PRESETS, getPresetByKey } from './official-presets';
import { endpointsFromProviderTypes } from '@libs/contracts';

@Controller('providers')
export class ProvidersController {
  constructor(private readonly providersService: ProvidersService) {}

  // ============================================================
  // 预设相关
  // ============================================================

  /**
   * GET /api/providers/presets — 获取官方预设列表（不含 Key）
   * 模型清单按 provider 从模型库（已同步 models.dev）解析「非废弃」模型，跟随最新。
   */
  @Get('presets')
  async getPresets() {
    const result = [];
    for (const preset of OFFICIAL_PRESETS) {
      const models = preset.provider
        ? await this.providersService.getNonDeprecatedModelsByProvider(preset.provider)
        : [];
      result.push({
        key: preset.key,
        label: preset.label,
        category: preset.category,
        formats: preset.formats,
        baseUrl: preset.baseUrl,
        endpoints: preset.endpoints,
        description: preset.description,
        icon: preset.icon,
        provider: preset.provider,
        modelIds: preset.modelIds,
        modelCount: models.length,
        models: models.map((m) => ({
          id: m.id,
          name: m.name,
          capabilities: m.capabilities,
        })),
      });
    }
    return result;
  }

  // ============================================================
  // CRUD
  // ============================================================

  /**
   * GET /api/providers — 渠道列表（Key 脱敏）
   * 支持 search/status/sort/order/page/pageSize；带分页/搜索/筛选参数时返回分页结构，否则返回数组（兼容旧调用）。
   */
  @Get()
  list(
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('sort') sort?: string,
    @Query('order') order?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const numericPage = page ? Number(page) : undefined;
    const numericPageSize = pageSize ? Number(pageSize) : undefined;
    const shouldUsePaged =
      Boolean(search?.trim() || status?.trim()) ||
      Number.isFinite(numericPage) ||
      Number.isFinite(numericPageSize);

    const sortFilter = ['name', 'status', 'createdAt', 'updatedAt'].includes(sort ?? '')
      ? sort
      : undefined;
    const orderFilter = order === 'asc' ? 'asc' : 'desc';

    if (shouldUsePaged) {
      return this.providersService.listPaged({
        search,
        status: status === 'active' || status === 'disabled' ? status : undefined,
        sort: sortFilter as 'name' | 'status' | 'createdAt' | 'updatedAt' | undefined,
        order: orderFilter,
        page: numericPage,
        pageSize: numericPageSize,
      });
    }

    return this.providersService.list();
  }

  /**
   * GET /api/providers/active — 活跃渠道列表（供 Agent 配置选择）
   */
  @Get('active')
  listActive() {
    return this.providersService.listActive();
  }

  /**
   * GET /api/providers/:id — 渠道详情
   */
  @Get(':id')
  get(@Param('id') id: string) {
    return this.providersService.get(id);
  }

  /**
   * POST /api/providers — 创建自定义渠道
   */
  @Post()
  async create(@Body() dto: CreateProviderDto) {
    return this.providersService.create({
      name: dto.name,
      type: dto.type,
      baseUrl: dto.baseUrl,
      endpoints: dto.endpoints,
      apiKey: dto.apiKey,
      supportedModels: dto.supportedModels,
    });
  }

  /**
   * POST /api/providers/from-preset — 从官方预设一键开通
   */
  @Post('from-preset')
  async createFromPreset(@Body() dto: CreateProviderFromPresetDto) {
    const preset = getPresetByKey(dto.presetKey);
    if (!preset) {
      throw new HttpException(`预设 "${dto.presetKey}" 不存在`, HttpStatus.NOT_FOUND);
    }

    const baseUrl = dto.baseUrl || preset.baseUrl;
    const presetModels = preset.provider
      ? await this.providersService.getNonDeprecatedModelsByProvider(preset.provider)
      : [];
    const endpoints = dto.endpoints ?? preset.endpoints ?? endpointsFromProviderTypes(preset.formats, baseUrl);
    const supportedModels = dto.supportedModels ?? presetModels.map((m) => m.id);
    const provider = await this.providersService.createFromPreset({
      presetKey: dto.presetKey,
      apiKey: dto.apiKey,
      name: dto.name,
      defaultName: preset.label,
      type: preset.formats[0],
      baseUrl,
      endpoints,
      supportedModels,
    });

    return {
      ...provider.toObject(),
      presetLabel: preset.label,
      importedModelCount: supportedModels.length,
    };
  }

  /**
   * PATCH /api/providers/:id — 编辑渠道
   */
  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateProviderDto) {
    return this.providersService.update(id, {
      name: dto.name,
      type: dto.type,
      baseUrl: dto.baseUrl,
      endpoints: dto.endpoints,
      apiKey: dto.apiKey,
      supportedModels: dto.supportedModels,
    });
  }

  /**
   * POST /api/providers/:id/disable — 禁用渠道
   */
  @Post(':id/disable')
  async disable(@Param('id') id: string) {
    return this.providersService.disable(id);
  }

  /**
   * POST /api/providers/:id/enable — 启用渠道
   */
  @Post(':id/enable')
  async enable(@Param('id') id: string) {
    return this.providersService.enable(id);
  }

  /**
   * POST /api/providers/:id/unbind-preset — 解绑官方预设（渠道转为自定义，模型列表保留）
   */
  @Post(':id/unbind-preset')
  async unbindPreset(@Param('id') id: string) {
    return this.providersService.unbindPreset(id);
  }

  /**
   * DELETE /api/providers/:id — 删除渠道
   */
  @Delete(':id')
  async remove(@Param('id') id: string) {
    await this.providersService.remove(id);
    return { success: true, message: `渠道 ${id} 已删除` };
  }

  // ============================================================
  // 连通性测试
  // ============================================================

  /**
   * POST /api/providers/:id/test — 连通性测试
   */
  @Post(':id/test')
  async testConnection(@Param('id') id: string, @Body() dto: TestProviderDto) {
    return this.providersService.testConnection(id, {
      modelId: dto.modelId,
      message: dto.message,
    });
  }

  // ============================================================
  // 模型同步
  // ============================================================

  /**
   * GET /api/providers/:id/resolve-models — 按渠道所属预设的 provider 解析「非废弃」模型（供「同步最新模型」）。
   */
  @Get(':id/resolve-models')
  async resolveModels(@Param('id') id: string) {
    const provider = await this.providersService.get(id);
    if (!provider.presetKey) {
      throw new HttpException('非预设渠道不支持同步模型', HttpStatus.BAD_REQUEST);
    }

    const preset = getPresetByKey(provider.presetKey);
    if (!preset || !preset.provider) {
      throw new HttpException(`预设 "${provider.presetKey}" 无 provider 映射`, HttpStatus.BAD_REQUEST);
    }

    const models = await this.providersService.getNonDeprecatedModelsByProvider(preset.provider);
    return {
      presetKey: provider.presetKey,
      presetLabel: preset.label,
      supportedModels: models.map((m) => m.id),
      models: models.map((m) => ({ id: m.id, name: m.name })),
      modelCount: models.length,
    };
  }

  /**
   * POST /api/providers/:id/sync-models — 从预设同步模型到模型库
   */
  @Post(':id/sync-models')
  async syncModels(@Param('id') id: string) {
    const provider = await this.providersService.get(id);
    if (!provider.presetKey) {
      throw new HttpException('非预设渠道不支持同步模型', HttpStatus.BAD_REQUEST);
    }

    const preset = getPresetByKey(provider.presetKey);
    if (!preset) {
      throw new HttpException(`预设 "${provider.presetKey}" 不存在`, HttpStatus.NOT_FOUND);
    }

    const models = preset.provider
      ? await this.providersService.getNonDeprecatedModelsByProvider(preset.provider)
      : [];

    return {
      presetKey: provider.presetKey,
      presetLabel: preset.label,
      models: models.map((m) => ({ id: m.id, name: m.name })),
      modelCount: models.length,
      hint: '模型列表来自模型库（已同步 models.dev 非废弃模型）',
    };
  }
}