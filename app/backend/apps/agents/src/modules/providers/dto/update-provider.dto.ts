import { IsString, IsArray, IsOptional, IsEnum, IsUrl, IsObject } from 'class-validator';
import { ProviderType } from '@libs/contracts';

export class UpdateProviderDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsEnum(['openai-compatible', 'anthropic', 'gemini'])
  type?: ProviderType;

  @IsOptional()
  @IsUrl({ require_tld: false })
  baseUrl?: string;

  @IsOptional()
  @IsObject()
  endpoints?: Record<string, { baseUrl: string }>;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  supportedModels?: string[];
}