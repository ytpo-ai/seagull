import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type EmployeeOnboardingDocument = EmployeeOnboarding & Document;

/** 员工入职引导状态（D-035）。 */
export enum OnboardingStatus {
  PENDING = 'pending',
  IN_PROGRESS = 'in-progress',
  DONE = 'done',
  SKIPPED = 'skipped',
}

/**
 * 员工入职引导（D-035）：员工维度的 onboarding 状态，与 connector_client 解耦。
 * - pending：管理员新增员工账号，已（或待）分配专属助理。
 * - in-progress：员工在 Rock 添加 connector key 后进入引导。
 * - done / skipped：入职流程完成或跳过。
 */
@Schema({ timestamps: true, collection: 'employee_onboarding' })
export class EmployeeOnboarding {
  @Prop({ required: true, unique: true, default: () => uuidv4() })
  id: string;

  @Prop({ required: true, unique: true, index: true })
  employeeId: string;

  @Prop({ enum: OnboardingStatus, default: OnboardingStatus.PENDING })
  status: OnboardingStatus;

  /** 专属助理 Agent ID（自动创建成功后回填）。 */
  @Prop()
  assistantAgentId?: string;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const EmployeeOnboardingSchema = SchemaFactory.createForClass(EmployeeOnboarding);
