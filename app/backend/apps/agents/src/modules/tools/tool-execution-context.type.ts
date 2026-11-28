import { CollaborationContext } from '@libs/contracts';

export interface ToolExecutionContext {
  collaborationContext?: CollaborationContext | Record<string, any>;
  taskType?: string;
  teamId?: string;
  taskId?: string;
  idempotencyKey?: string;
  auth?: {
    mode?: 'agent-api-key' | 'project-api-key' | 'internal-context' | 'legacy';
    scopes?: string[];
    permissions?: string[];
    jti?: string;
    /** bot key 解析出的 keyId（agent_api_keys._id）。 */
    keyId?: string;
    /** project key 解析出的 projectId（网关转发）。 */
    projectId?: string;
    /** project key 的 agent 白名单（空 = 项目下全部 agent）。 */
    allowedAgentIds?: string[];
  };
  originSessionId?: string;
  actor?: {
    employeeId?: string;
    role?: string;
  };
  assignedToolIds?: string[];
  /**
   * Project ID from orchestration plan (plan.projectId).
   * NOTE: This is typically an IncubationProject._id, NOT the local RdProject._id.
   * For the local RdProject ID, use collaborationContext.projectBinding.localProjectId.
   */
  projectId?: string;
  /** Local filesystem path of the bound project. */
  localProjectPath?: string;
}
