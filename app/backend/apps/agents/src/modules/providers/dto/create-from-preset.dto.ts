import { IsString, IsOptional, IsArray, IsObject } from 'class-validator';
import { ProviderEndpoints } from '@libs/contracts';

export class CreateProviderFromPresetDto {
  @IsString()
  presetKey: string;

  @IsString()
  apiKey: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  format?: string;

  @IsOptional()
  @IsString()
  baseUrl?: string;

  /** 编辑后的多协议端点（可选，缺省回退预设默认端点）。 */
  @IsOptional()
  @IsObject()
  endpoints?: ProviderEndpoints;

  /** 编辑后的模型 id 列表（可选，缺省回退预设 provider 的当前非废弃模型）。 */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  supportedModels?: string[];
}
