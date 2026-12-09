import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  SystemSetting,
  SystemSettingDocument,
} from '../../shared/schemas/system-setting.schema';

export const SETTING_REQUIRE_MFA = 'auth.requireMfa';

export interface SystemSettingsResponse {
  requireMfa: boolean;
}

export interface UpdateSystemSettingsDto {
  requireMfa?: boolean;
}

@Injectable()
export class SystemSettingService {
  constructor(
    @InjectModel(SystemSetting.name)
    private readonly systemSettingModel: Model<SystemSettingDocument>,
  ) {}

  /** 读取布尔型设置（缺省 defaultValue）。 */
  async getBool(key: string, defaultValue = false): Promise<boolean> {
    const doc = await this.systemSettingModel.findOne({ key }).lean().exec();
    if (!doc) {
      return defaultValue;
    }
    return this.toBoolean((doc as { value?: unknown }).value, defaultValue);
  }

  /** 写入设置（upsert）。 */
  async setValue(key: string, value: unknown): Promise<void> {
    await this.systemSettingModel
      .findOneAndUpdate({ key }, { $set: { value } }, { upsert: true, new: true })
      .exec();
  }

  /** 读取系统设置聚合视图。 */
  async getSettings(): Promise<SystemSettingsResponse> {
    return {
      requireMfa: await this.getBool(SETTING_REQUIRE_MFA, false),
    };
  }

  /** 更新系统设置（仅 requireMfa 可写）。 */
  async updateSettings(dto: UpdateSystemSettingsDto): Promise<SystemSettingsResponse> {
    const requireMfa = Boolean(dto?.requireMfa);
    await this.setValue(SETTING_REQUIRE_MFA, requireMfa);
    return { requireMfa };
  }

  private toBoolean(value: unknown, defaultValue: boolean): boolean {
    if (typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'number') {
      return value !== 0;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') {
        return true;
      }
      if (normalized === 'false' || normalized === '0') {
        return false;
      }
    }
    return defaultValue;
  }
}
