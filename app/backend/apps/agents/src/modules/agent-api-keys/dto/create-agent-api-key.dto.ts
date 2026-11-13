import { IsOptional, IsString } from 'class-validator';

export class CreateAgentApiKeyDto {
  @IsOptional()
  @IsString()
  name?: string;

  /** ISO 8601 过期时间；缺省不过期 */
  @IsOptional()
  @IsString()
  expiresAt?: string;
}
