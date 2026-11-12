import { IsString, IsOptional } from 'class-validator';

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
}