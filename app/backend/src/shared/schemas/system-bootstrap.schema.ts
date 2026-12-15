import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

/**
 * 系统启动/初始化状态（单例集合 system_bootstrap）。
 * 用于「首次启动引导」与「seed 数据/格式变化后迁移」的观测与状态同步。
 *
 * - status: uninitialized（首次启动）/ initializing / migrating / ready
 * - seedManifestVersion: 已安装的 app/data/seed/manifest.json 版本号；落后于当前 manifest 即触发 migration
 * - steps: 分步执行进度（admin / channels / models / roles-tools-bots）
 */
export const BOOTSTRAP_STATUSES = ['uninitialized', 'initializing', 'migrating', 'ready'] as const;
export type BootstrapStatus = (typeof BOOTSTRAP_STATUSES)[number];

export const BOOTSTRAP_STEPS = ['admin', 'models', 'channels', 'roles-tools-bots', 'onboarding-data'] as const;
export type BootstrapStep = (typeof BOOTSTRAP_STEPS)[number];

export type BootstrapStepState = {
  status?: 'pending' | 'running' | 'done' | 'skipped' | 'failed';
  startedAt?: Date;
  finishedAt?: Date;
  error?: string;
};

export type SystemBootstrapDocument = SystemBootstrap & Document;

@Schema({ timestamps: true, collection: 'system_bootstrap' })
export class SystemBootstrap {
  @Prop({ required: true, unique: true, default: () => uuidv4() })
  id: string;

  @Prop({ required: true, type: String, enum: BOOTSTRAP_STATUSES, default: 'uninitialized' })
  status: BootstrapStatus;

  @Prop({ default: 0 })
  seedManifestVersion: number;

  @Prop({ trim: true })
  installedTeamTemplate?: string;

  @Prop({ trim: true })
  defaultModelId?: string;

  @Prop({ trim: true })
  defaultProviderId?: string;

  @Prop({ type: Object, default: {} })
  steps: Partial<Record<BootstrapStep, BootstrapStepState>>;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const SystemBootstrapSchema = SchemaFactory.createForClass(SystemBootstrap);
