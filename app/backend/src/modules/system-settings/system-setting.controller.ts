import { Body, Controller, Get, Put } from '@nestjs/common';
import {
  SystemSettingService,
  SystemSettingsResponse,
  UpdateSystemSettingsDto,
} from './system-setting.service';

/**
 * 系统设置。写操作（PUT）由网关 isAdminMutation 拦截（仅 admin），读操作任意已登录用户可用。
 */
@Controller('system-settings')
export class SystemSettingController {
  constructor(private readonly systemSettingService: SystemSettingService) {}

  @Get()
  async get(): Promise<SystemSettingsResponse> {
    return this.systemSettingService.getSettings();
  }

  @Put()
  async update(@Body() dto: UpdateSystemSettingsDto): Promise<SystemSettingsResponse> {
    return this.systemSettingService.updateSettings(dto || {});
  }
}
