import type { AgentBusinessRole, AgentTestResult, AgentTier, AgentToolPermissionSet } from '../../services/agentService';
import type { UnbindBlocker } from '../../services/connectorService';
import type { Agent, AIModel } from '../../types';

export type TierFilter = 'all' | AgentTier;

export type AgentSort = 'default' | 'name' | 'createdAt';

export interface AgentToolItem {
  id: string;
  toolId?: string;
  name: string;
  description?: string;
  enabled?: boolean;
  provider?: string;
  namespace?: string;
  requiredPermissions?: Array<{ id?: string }>;
}

export interface GroupedToolItems {
  namespace: string;
  items: AgentToolItem[];
}

export type CreateAgentPayload = Omit<Agent, 'id' | 'createdAt' | 'updatedAt'>;

export interface CreateAgentModalProps {
  availableModels: AIModel[];
  availableTools: AgentToolItem[];
  toolPermissionSets: AgentToolPermissionSet[];
  businessRoles: AgentBusinessRole[];
  isLoading: boolean;
  onClose: () => void;
  onCreate: (payload: CreateAgentPayload) => void;
}

export interface EditAgentModalProps {
  agent: Agent;
  availableModels: AIModel[];
  availableTools: AgentToolItem[];
  toolPermissionSets: AgentToolPermissionSet[];
  businessRoles: AgentBusinessRole[];
  onClose: () => void;
  onSave: (updates: Partial<Agent>) => void;
  isLoading: boolean;
  /** 系统管理员：可编辑「是否可认领」 */
  isAdmin?: boolean;
}

export interface ModelTestPanelProps {
  selectedModel: AIModel | undefined;
  selectedModelId: string;
  testResult: AgentTestResult | null;
  testedModelId: string | null;
  isTesting: boolean;
  streamingResponse: string;
  onTest: () => void;
}

export interface AgentFormSyncInput {
  nextRoleId: string;
  currentRoleId: string;
  agentName: string;
  currentSystemPrompt: string;
  currentSelectedTools: string[];
  emptyPromptFallback?: 'keep-current' | 'empty';
}

export interface AgentFormSyncResult {
  tier: AgentTier;
  systemPrompt: string;
  selectedTools: string[];
}

export interface AgentCardProps {
  agent: Agent;
  roleName: string;
  tierLabel: string;
  /** 所属项目名称（无项目时展示「全局」） */
  projectName?: string;
  /** 模型渠道名（内部渠道 Provider 名称，未绑定回退外部 provider，REQ-0200） */
  modelChannelName?: string;
  /** Bot 主人（认领该 Bot 的员工名，未认领显示「未认领」，REQ-0200） */
  ownerName?: string;
  isStartingChat: boolean;
  hasAvatarLoadError: boolean;
  onAvatarError: () => void;
  onStartChat: () => void;
  onViewDetail: () => void;
  onToggleActive: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** 克隆：用该 bot 的配置创建新 bot（REQ-0203） */
  onClone: () => void;
  /** 复制/导出 Bot JSON 配置（REQ-0204） */
  onExport: () => void;
  /** 专属助理角色（human-exclusive-assistant）才展示「模版」入口 */
  isExclusiveAssistant: boolean;
  onSetTemplate: () => void;
  /** 认领交互（CONNECTOR_REQ-005） */
  isClaimable: boolean;
  claimState: 'mine' | 'others' | 'unclaimed';
  isClaiming: boolean;
  /** 系统管理员：认领按钮显示「分配」；普通成员：显示「认领」 */
  isAdmin: boolean;
  onClaim: () => void;
  onRelease: () => void;
  /** 是否可解绑（后端派生）；false 时点击释放由页面弹框提示 */
  canUnbind?: boolean;
  /** 不可解绑原因列表 */
  unbindBlockers?: UnbindBlocker[];
  /** 工作交接入口（不可解绑时引导） */
  onHandoff?: () => void;
}
