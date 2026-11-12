import { IsString, IsOptional } from 'class-validator';

export class TestProviderDto {
  @IsOptional()
  @IsString()
  modelId?: string;

  @IsOptional()
  @IsString()
  message?: string;
}