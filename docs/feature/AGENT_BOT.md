# Agent BOT Management（Agent BOT 管理）

## 1. 功能设计

### 1.1 目标

- 提供 Agent 的统一管理入口，支持创建、编辑、启停、删除与详情查看。
- 提供 Agent 列表可视化与角色信息聚合，便于快速识别人员职责与模型配置。
- 在创建流程中统一基础信息、模型设置与工具设置，降低配置错误。

### 1.2 核心交互

1. 列表展示：Agent 以人物卡片形式展示，卡片顶部 header 左侧显示工号、右侧显示状态；正文包含头像、名称、角色、模型与工具数量。
2. 头像兜底：当 Agent 未配置头像或头像加载失败时，展示默认头像。
3. 创建 Agent：在创建弹窗中先完成基础信息，再进行模型设置与工具设置；模型设置位于工具设置上方。
4. 快捷操作：每张卡片支持开始聊天、查看详情、启停、编辑、删除；「⋯」更多操作菜单支持克隆（用当前 Bot 配置创建新 Bot）。
5. Config 编辑：创建/编辑弹窗已隐藏 `config` JSON 输入区与「每日 Cost 额度」输入框（`budget`/`llm` 结构化交互 UI 待后续，见 `docs/TODO.md` TODO-007~008；`execution` opencode router 已随 opencode 下线移除，见 TODO-009 / PLAN-0315）。
6. 工具分配即授权（2026-12-09，REQ-0212/0213）：创建/编辑 Agent 时勾选工具即可调用，不再有「自动赋权」开关与工具权限徽标；`Agent.permissions` 字段与相关逻辑已整体删除（迁移脚本 `migrate:remove-agent-permissions`）。工具 `requiredPermissions` 仅保留为元数据，不参与鉴权。
7. 菜单归属：前端导航将“Role”入口挂载到“智能体管理”分组下，统一 Agent 与角色配置入口。
8. 基础信息布局：编辑弹窗中「能力集（逗号分隔）」字段用于维护职责与能力标签。
9. 详情页（`/agents/:id`）：Tab 为「基础信息 / Session / 日志 / 备忘录」，默认「基础信息」；「基础信息」只读展示基础设置（角色/职级、岗位、创建时间、能力集与 Prompt 折叠查看）、模型（含渠道/API Key/每日 Cost 额度）、技能（标注默认激活）、工具（命名空间），所有 id 解析为名称；头部操作收敛为 `…` 更多操作菜单（编辑 / 交接 / 删除）——编辑复用列表页的编辑抽屉、删除复用二次确认后回列表、交接打开右侧抽屉承载岗位交接（支持 `?tab=handover` 深链自动展开）。

### 1.3 Agent Config 设计（本轮新增）

- 目标：为 Agent 提供统一可扩展配置承载，避免将执行策略硬编码在 prompt。
- 字段：`config`（JSON Object），默认 `{}`，历史数据缺失时按 `{}` 处理。
- 首批命名空间：
  - `execution`：执行通道与模型策略（provider/toolId/endpointRef/modelPolicy）——`config.execution` 解析已随 opencode 主动触发下线移除（PLAN-0315 / REQ-0282）。
  - `budget`：按 `agent + period` 的配额策略（period/limit/unit）。
- 约束：
  - 创建与更新均支持 `config` 入参。
  - 查询接口返回 `config` 原始对象，不做字段裁剪。
  - 后端执行最小结构校验，未知子键允许透传，为后续扩展预留空间。
- 现状（2026-12-31）：前端已隐藏 `config` 手写 JSON 编辑与「每日 Cost 额度」输入框；`budget`/`llm` 结构化交互 UI 待后续（`docs/TODO.md` TODO-007~008），opencode 下线已完成（TODO-009 / PLAN-0315），后端 `execution` 解析已移除，`budget`（预算闸门）/`llm` 解析保留。

### 1.4 状态与约束

- Agent 状态：`活跃` / `非活跃`，影响聊天入口可用性。
- 工具选择：白名单模式下，仅可选择当前角色工具权限集中允许的工具。
- 模型密钥：API Key 按模型 provider 过滤，仅展示匹配且活跃的密钥。
- Config 兼容：当 `config` 缺失或为空对象时，不影响历史 Agent 管理与执行流程。
- 角色主数据：由 agents 服务内 `agent_roles` 集合维护，Agent 侧通过 `/agents/roles*` 读取与校验。
- Prompt 可选：`systemPrompt` 允许为空，创建时由后端以「我是 {name}，角色 {roleName}（{roleCode}）。{role.description}」身份模板兜底；编辑时前端不再强制必填。
- 描述字段：`Agent.description` 已下线（REQ-0163），身份与职责由 `systemPrompt` 统一承载，角色描述（`role.description`）作为兜底。

---

## 2. 需求追溯

| Plan | Requirement | Development | Fix |
|------|------------|-------------|-----|
| [AGENT_MG_MODEL_SELECTION_FILTER_SORT_PLAN](../plan/AGENT_MG_MODEL_SELECTION_FILTER_SORT_PLAN.md) | [REQ-0005_MODEL_SELECTION_FILTER_SORT](../requirement/REQ-0005_MODEL_SELECTION_FILTER_SORT.md) | [开发记录](../development/REQ-0005_DEVELOPMENT.md) | — |
| [AGENT_MG_AGENT_LIST_FILTER_PERSIST_PLAN](../plan/AGENT_MG_AGENT_LIST_FILTER_PERSIST_PLAN.md) | [REQ-0006_AGENT_LIST_FILTER_PERSIST](../requirement/REQ-0006_AGENT_LIST_FILTER_PERSIST.md) | [开发记录](../development/REQ-0006_DEVELOPMENT.md) | — |
| [SEAGULL_CP_M5_HANDOVER_PLAN](../plan/SEAGULL_CP_M5_HANDOVER_PLAN.md) | [REQ-0009_AGENT_HANDOVER](../requirement/REQ-0009_AGENT_HANDOVER.md) | [开发记录](../development/REQ-0009_DEVELOPMENT.md) | — |
| [EXCLUSIVE_ASSISTANT_BOT_MANAGEMENT_PLAN](../plan/EXCLUSIVE_ASSISTANT_BOT_MANAGEMENT_PLAN.md) | [REQ-0010_EXCLUSIVE_ASSISTANT_POSITION_TEMPLATE](../requirement/REQ-0010_EXCLUSIVE_ASSISTANT_POSITION_TEMPLATE.md) | [开发记录](../development/REQ-0010_DEVELOPMENT.md) | — |
| | [REQ-0011_AGENT_TIER_4_LEVEL](../requirement/REQ-0011_AGENT_TIER_4_LEVEL.md) | [开发记录](../development/REQ-0011_DEVELOPMENT.md) | — |
| | [REQ-0012_AGENTBOT_TEXT_SEARCH](../requirement/REQ-0012_AGENTBOT_TEXT_SEARCH.md) | [开发记录](../development/REQ-0012_DEVELOPMENT.md) | — |
| [AGENT_MG_UI_COMPLIANCE_PLAN](../plan/AGENT_MG_UI_COMPLIANCE_PLAN.md) | [REQ-0116_AGENT_BOT_LIST_CARD_REFACTOR](../requirement/REQ-0116_AGENT_BOT_LIST_CARD_REFACTOR.md) | [开发记录](../development/REQ-0116_DEVELOPMENT.md) | — |
| | [REQ-0117_AGENT_EDIT_CREATE_DRAWER_PROMPT](../requirement/REQ-0117_AGENT_EDIT_CREATE_DRAWER_PROMPT.md) | [开发记录](../development/REQ-0117_DEVELOPMENT.md) | — |
| | [REQ-0118_AGENT_MG_SEMANTIC_UI_COMPONENTS](../requirement/REQ-0118_AGENT_MG_SEMANTIC_UI_COMPONENTS.md) | [开发记录](../development/REQ-0118_DEVELOPMENT.md) | — |
| | [REQ-0119_AGENT_DETAIL_BASIC_INFO_TAB](../requirement/REQ-0119_AGENT_DETAIL_BASIC_INFO_TAB.md) | [开发记录](../development/REQ-0119_DEVELOPMENT.md) | — |
| [BOT_CHANNEL_PROTOCOL_DISPLAY_PLAN](../plan/BOT_CHANNEL_PROTOCOL_DISPLAY_PLAN.md) | [REQ-0143_BOT_CHANNEL_PROTOCOL_DISPLAY](../requirement/REQ-0143_BOT_CHANNEL_PROTOCOL_DISPLAY.md) | [开发记录](../development/REQ-0143_DEVELOPMENT.md) | — |
| [AGENT_DESCRIPTION_REMOVAL_PLAN](../plan/AGENT_DESCRIPTION_REMOVAL_PLAN.md) | [REQ-0163_AGENT_DESCRIPTION_REMOVAL](../requirement/REQ-0163_AGENT_DESCRIPTION_REMOVAL.md) | [开发记录](../development/REQ-0163_DEVELOPMENT.md) | — |
| [AGENT_BOT_MGMT_OPTIMIZATION_PLAN](../plan/AGENT_BOT_MGMT_OPTIMIZATION_PLAN.md) | [REQ-0199_BUILTIN_BOT_SEED_PROTECT](../requirement/REQ-0199_BUILTIN_BOT_SEED_PROTECT.md) | [开发记录](../development/REQ-0199_DEVELOPMENT.md) | — |
| | [REQ-0200_BOT_LIST_CARD_REFACTOR](../requirement/REQ-0200_BOT_LIST_CARD_REFACTOR.md) | [开发记录](../development/REQ-0200_DEVELOPMENT.md) | — |
| | [REQ-0201_BOT_CREATE_WIZARD_DETAIL](../requirement/REQ-0201_BOT_CREATE_WIZARD_DETAIL.md) | [开发记录](../development/REQ-0201_DEVELOPMENT.md) | — |
| | [REQ-0202_BOT_CREATE_EDIT_MODAL_OPT](../requirement/REQ-0202_BOT_CREATE_EDIT_MODAL_OPT.md) | [开发记录](../development/REQ-0202_DEVELOPMENT.md) | — |
| | [REQ-0203_BOT_CARD_CLONE](../requirement/REQ-0203_BOT_CARD_CLONE.md) | [开发记录](../development/REQ-0203_DEVELOPMENT.md) | — |
| | [REQ-0204_BOT_JSON_IMPORT_EXPORT](../requirement/REQ-0204_BOT_JSON_IMPORT_EXPORT.md) | [开发记录](../development/REQ-0204_DEVELOPMENT.md) | — |
| [BOT_PROJECT_PERMISSION_PLAN](../plan/BOT_PROJECT_PERMISSION_PLAN.md) | [REQ-0239_PROJECT_CREDENTIAL_AND_SEAGULL_DIR](../requirement/REQ-0239_PROJECT_CREDENTIAL_AND_SEAGULL_DIR.md) | [开发记录](../development/REQ-0239_DEVELOPMENT.md) | — |
| | [REQ-0240_PROJECT_TOKEN_BINARY_AND_SKILL](../requirement/REQ-0240_PROJECT_TOKEN_BINARY_AND_SKILL.md) | [开发记录](../development/REQ-0240_DEVELOPMENT.md) | — |
| | [REQ-0241_RELAY_PROJECT_TOKEN_GATE](../requirement/REQ-0241_RELAY_PROJECT_TOKEN_GATE.md) | [开发记录](../development/REQ-0241_DEVELOPMENT.md) | — |
| | [REQ-0242_PROJECT_CARD_SETTINGS_DRAWER](../requirement/REQ-0242_PROJECT_CARD_SETTINGS_DRAWER.md) | [开发记录](../development/REQ-0242_DEVELOPMENT.md) | — |
| | [REQ-0250_PROJECT_ENABLE_COPY_CONVERGE](../requirement/REQ-0250_PROJECT_ENABLE_COPY_CONVERGE.md) | [开发记录](../development/REQ-0250_DEVELOPMENT.md) | — |
| | [REQ-0258_RUN_DIALOG_BOT_SELECTION](../requirement/REQ-0258_RUN_DIALOG_BOT_SELECTION.md) | [开发记录](../development/REQ-0258_DEVELOPMENT.md) | — |
| [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) | [REQ-0245_RELAY_MCP_TOKEN_GATE](../requirement/REQ-0245_RELAY_MCP_TOKEN_GATE.md) | [开发记录](../development/REQ-0245_DEVELOPMENT.md) | — |
| | [REQ-0246_SEAGULL_MCP_RELAYED_AUTH](../requirement/REQ-0246_SEAGULL_MCP_RELAYED_AUTH.md) | [开发记录](../development/REQ-0246_DEVELOPMENT.md) | — |
| | [REQ-0247_EXPLICIT_TOKEN_REGISTER_SESSION_INFO](../requirement/REQ-0247_EXPLICIT_TOKEN_REGISTER_SESSION_INFO.md) | [开发记录](../development/REQ-0247_DEVELOPMENT.md) | — |
| | [REQ-0248_TOKEN_BINARY_PROVISION](../requirement/REQ-0248_TOKEN_BINARY_PROVISION.md) | [开发记录](../development/REQ-0248_DEVELOPMENT.md) | — |
| | [REQ-0249_BOT_TOKEN_INSTALL_DEPLOY_ABSOLUTE_PATH](../requirement/REQ-0249_BOT_TOKEN_INSTALL_DEPLOY_ABSOLUTE_PATH.md) | [开发记录](../development/REQ-0249_DEVELOPMENT.md) | — |
| | [REQ-0253_MCP_SSE_TOOLS_LIST_CHANGED](../requirement/REQ-0253_MCP_SSE_TOOLS_LIST_CHANGED.md) | [开发记录](../development/REQ-0253_DEVELOPMENT.md) | — |
| | [REQ-0254_RELAY_MCP_SSE_PASSTHROUGH](../requirement/REQ-0254_RELAY_MCP_SSE_PASSTHROUGH.md) | [开发记录](../development/REQ-0254_DEVELOPMENT.md) | — |
| [AGENT_MODEL_REASONING_LEVEL_PLAN](../plan/AGENT_MODEL_REASONING_LEVEL_PLAN.md) | [REQ-0243_AGENT_MODEL_REASONING_LEVEL](../requirement/REQ-0243_AGENT_MODEL_REASONING_LEVEL.md) | [开发记录](../development/REQ-0243_DEVELOPMENT.md) | — |
| | [REQ-0244_EXECUTOR_REASONING_RELAY](../requirement/REQ-0244_EXECUTOR_REASONING_RELAY.md) | [开发记录](../development/REQ-0244_DEVELOPMENT.md) | — |
| | [REQ-0251_REASONING_EFFORT_FOUR_LEVEL](../requirement/REQ-0251_REASONING_EFFORT_FOUR_LEVEL.md) | [开发记录](../development/REQ-0251_DEVELOPMENT.md) | — |
| [OPENCODE_ACTIVE_TRIGGER_REMOVAL_PLAN](../plan/OPENCODE_ACTIVE_TRIGGER_REMOVAL_PLAN.md) | [REQ-0282 后端 opencode 主动触发链路清理](../requirement/REQ-0282_OPENCODE_ACTIVE_TRIGGER_BACKEND_REMOVAL.md) | [开发记录](../development/REQ-0282_DEVELOPMENT.md) | — |
| | [REQ-0283 前端与文档 opencode 清理](../requirement/REQ-0283_OPENCODE_FRONTEND_DOCS_CLEANUP.md) | [开发记录](../development/REQ-0283_DEVELOPMENT.md) | — |

---

## 3. 相关文档

### 规划文档 (docs/plan/)

| 文件 | 说明 |
|------|------|
| `AGENT_MANAGEMENT_PERSON_CARD_UI_PLAN.md` | Agent 管理页人物卡片与创建顺序优化计划 |
| `AGENTS_PAGE_SPLIT_REFACTOR_PLAN.md` | Agent 管理页页面拆分重构计划 |
| `AGENT_MG_MODEL_SELECTION_FILTER_SORT_PLAN.md` | Agent 编辑模型选择：按 API Key 供应商过滤并按价格排序 |
| `AGENT_MG_AGENT_LIST_FILTER_PERSIST_PLAN.md` | Agent 列表筛选状态持久化计划 |
| `AGENT_CONFIG_JSON_EXTENSION_PLAN.md` | Agent `config` 字段扩展计划 |

### 需求文档 (docs/requirement/)

| 文件 | 说明 |
|------|------|
| `REQ-0005_MODEL_SELECTION_FILTER_SORT.md` | Agent 模型候选过滤与价格排序优化 |
| `REQ-0006_AGENT_LIST_FILTER_PERSIST.md` | Agent 列表筛选项 localStorage 持久化 |

### 开发总结 (docs/development/)

| 文件 | 说明 |
|------|------|
| (待补充) | Agent 管理页人物卡片与创建顺序优化开发总结 |

### 技术/接口文档 (docs/technical/, docs/api/)

| 文件 | 说明 |
|------|------|
| `api/AGENTS_API.md` | Agent 创建/更新/查询接口口径 |
| `technical/BOT_SESSION_AUTH_TOKEN_GATE.MD` | Bot 会话鉴权与 Token 门禁（token 签名 / relay MCP / 会话指纹 / 项目访问）技术设计 |

---

## 4. 相关代码文件

### 前端页面 (frontend/src/pages/)

| 文件 | 功能 |
|------|------|
| `Agents.tsx` | Agent 管理主页面编排层（列表筛选、卡片编排、弹窗状态管理） |

### 前端组件 (frontend/src/components/agents/)

| 文件 | 功能 |
|------|------|
| `AgentListHeader.tsx` | 页面标题、Tier 筛选、创建入口 |
| `AgentCard.tsx` | Agent 人物卡片展示与快捷操作 |
| `CreateAgentModal.tsx` | 创建 Agent 弹窗 |
| `EditAgentModal.tsx` | 编辑 Agent 弹窗（三 Tab） |
| `ModelTestPanel.tsx` | 模型流式测试面板 |
| `hooks/useAgentListData.ts` | Agent 列表相关查询与 mutation 聚合 |
| `hooks/useAgentToolFilter.ts` | 角色白名单工具过滤与分组 |
| `hooks/useAgentFormSync.ts` | Create/Edit 角色切换联动逻辑复用 |
| `constants.ts` | Tier/Namespace 展示常量 |
| `utils.ts` | 共享工具函数（provider/tier/tool/config） |
| `types.ts` | 组件 Props 与局部类型定义 |

### 前端服务 (frontend/src/services/)

| 文件 | 功能 |
|------|------|
| `agentService.ts` | Agent 列表、创建、更新、删除、测试、权限集接口封装 |
