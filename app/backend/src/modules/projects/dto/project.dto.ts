import { IsString, IsOptional, IsArray, IsBoolean, IsIn } from 'class-validator';

export class CreateProjectDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  slug?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  localDirectory?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  adminIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  memberIds?: string[];

  @IsOptional()
  @IsString()
  externalLink?: string;
}

export class UpdateProjectDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  slug?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  localDirectory?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  adminIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  memberIds?: string[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  externalLink?: string;
}

export class CreateApiKeyDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  agentIds?: string[];
}

export class AssignAgentDto {
  @IsString()
  agentId: string;

  /** 项目内角色（manager=管理 / member=非管理）；缺省 member（REQ-0165）。 */
  @IsOptional()
  @IsIn(['manager', 'member'])
  projectRole?: 'manager' | 'member';
}

export class AddMemberDto {
  @IsString()
  employeeId: string;
}