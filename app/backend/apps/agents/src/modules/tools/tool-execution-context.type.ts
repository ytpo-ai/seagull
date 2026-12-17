import { CollaborationContext } from '@libs/contracts';

export interface ToolExecutionContext {
  collaborationContext?: CollaborationContext | Record<string, any>;
  taskType?: string;
  teamId?: string;
  taskId?: string;
  idempotencyKey?: string;
  auth?: {
    mode?: 'agent-api-key' | 'relayed';
    /** bot key 解析出的 keyId（agent_api_keys._id）。 */
    keyId?: string;
    /** relay 转发时 connector 的 employeeId（relayed 模式）。 */
    employeeId?: string;
    /** relay 转发时 connector 的 clientId（relayed 模式）。 */
    connectorClientId?: string;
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
