export type ResponseDirective = 'json-only' | 'json-preferred' | 'text';

export type ScenarioMode = 'meeting' | 'inner-message' | 'chat';

/** Skill 激活配置（独立于场景维度，由调用方控制） */
export interface SkillActivation {
  mode: 'precise' | 'tags';
  /** precise 模式：精确 skillIds 白名单 */
  skillIds?: string[];
  /** tags 模式：调用方传入的任务标签列表，与 skill.tags 中的 {level}:{label}:{rule} 做交集匹配 */
  tags?: string[];
}

export interface CollaborationContextBase {
  scenarioMode: ScenarioMode;
  responseDirective: ResponseDirective;
  /** Skill 激活配置，独立于场景维度 */
  skillActivation?: SkillActivation;
  [key: string]: unknown;
}

export interface MeetingCollaborationContext extends CollaborationContextBase {
  scenarioMode: 'meeting';
  meetingId: string;
  meetingTitle?: string;
  meetingDescription?: string;
  meetingType?: string;
  agenda?: string;
  participants?: Array<{
    id: string;
    name?: string;
    type?: 'employee' | 'agent';
    role?: 'host' | 'participant';
  }>;
  participantProfiles?: unknown[];
  commandPriority?: {
    highestAuthority: string;
    exclusiveAssistantOverride: boolean;
  };
  collaborationMode?: 'meeting';
  initiatorId?: string;
}

export interface ProjectBinding {
  localPath?: string;
  opencodeProjectPath?: string;
  /** local RdProject._id — the ei_projects document ID for sourceType='local' */
  localProjectId?: string;
}

export interface InnerMessageCollaborationContext extends CollaborationContextBase {
  scenarioMode: 'inner-message';
  responseDirective: 'json-only' | 'text';
  messageId?: string;
  eventType?: string;
  senderAgentId?: string;
  triggerSource?: string;
  meetingId?: string;
  planId?: string;
  scheduleId?: string;
  runtimeTaskType?: 'internal_message' | 'scheduled_task';
}

export interface ChatCollaborationContext extends CollaborationContextBase {
  scenarioMode: 'chat';
  responseDirective: 'text';
  initiator?: {
    id: string;
    name: string;
    type: 'employee' | 'agent';
  };
}

export type CollaborationContext =
  | MeetingCollaborationContext
  | InnerMessageCollaborationContext
  | ChatCollaborationContext;

export function isMeetingContext(ctx: CollaborationContext): ctx is MeetingCollaborationContext {
  return ctx.scenarioMode === 'meeting';
}

export function isInnerMessageContext(ctx: CollaborationContext): ctx is InnerMessageCollaborationContext {
  return ctx.scenarioMode === 'inner-message';
}

export function isChatContext(ctx: CollaborationContext): ctx is ChatCollaborationContext {
  return ctx.scenarioMode === 'chat';
}

export function isJsonOutputRequired(ctx: CollaborationContext): boolean {
  return ctx.responseDirective === 'json-only';
}