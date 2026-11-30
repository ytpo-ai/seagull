import { IsObject, IsOptional, IsString } from 'class-validator';

/**
 * 下发 bootstrap 初始化命令的请求体。
 * 由 legacy 全局 ValidationPipe（whitelist + forbidNonWhitelisted）校验。
 */
export class DispatchBootstrapCommandDto {
  @IsString()
  commandType: string;

  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;
}
