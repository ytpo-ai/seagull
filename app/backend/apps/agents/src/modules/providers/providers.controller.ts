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
import { OFFICIAL_PRESETS, getPresetByKey, getPresetModelIds } from './official-presets';
import { endpointsFromProviderTypes } from '@libs/contracts';

@Controller('providers')
export class ProvidersController {
  constructor(private readonly providersService: ProvidersService) {}

  // ============================================================
  // 预设相关
  // ============================================================

  /**
   * GET /api/providers/presets — 获取官方预设列表（不含 Key）
   */
  @Get('presets')
  getPresets() {
    return OFFICIAL_PRESETS.map((preset) => ({
      key: preset.key,
      label: preset.label,
      category: preset.category,
      formats: preset.formats,
      baseUrl: preset.baseUrl,
      endpoints: preset.endpoints,
      description: preset.description,
      icon: preset.icon,
      modelCount: preset.models.length,
      models: preset.models.map((m) => ({
        id: m.id,
        name: m.name,
        capabilities: m.capabilities,
      })),
    }));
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
    const provider = await this.providersService.createFromPreset({
      presetKey: dto.presetKey,
      apiKey: dto.apiKey,
      name: dto.name,
      defaultName: preset.label,
      type: preset.formats[0],
      baseUrl,
      endpoints: preset.endpoints ?? endpointsFromProviderTypes(preset.formats, baseUrl),
      supportedModels: getPresetModelIds(dto.presetKey),
    });

    return {
      ...provider.toObject(),
      presetLabel: preset.label,
      importedModelCount: preset.models.length,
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

    // 返回预设的模型列表（实际导入由 ModelManagementService.seedDefaultModels 负责）
    return {
      presetKey: provider.presetKey,
      presetLabel: preset.label,
      models: preset.models.map((m) => ({ id: m.id, name: m.name })),
      modelCount: preset.models.length,
      hint: '模型同步需调用 model-management API 导入',
    };
  }
}