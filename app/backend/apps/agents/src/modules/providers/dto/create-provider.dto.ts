import { IsString, IsArray, IsOptional, IsEnum, IsUrl, IsObject } from 'class-validator';
import { ProviderType } from '@libs/contracts';

export class CreateProviderDto {
  @IsString()
  name: string;

  @IsEnum(['openai-compatible', 'anthropic', 'gemini'])
  type: ProviderType;

  @IsUrl({ require_tld: false })
  baseUrl: string;

  @IsOptional()
  @IsObject()
  endpoints?: Record<string, { baseUrl: string }>;

  @IsString()
  apiKey: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  supportedModels?: string[];
}