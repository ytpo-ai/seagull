# Agent Management（Agent 管理）

## 1. 功能设计

### 1.1 目标

- 提供 Agent 的统一管理入口，支持创建、编辑、启停、删除与详情查看。
- 提供 Agent 列表可视化与角色信息聚合，便于快速识别人员职责与模型配置。
- 在创建流程中统一基础信息、模型设置与工具设置，降低配置错误。

### 1.2 核心交互

1. 列表展示：Agent 以人物卡片形式展示，包含头像、名称、角色、状态、模型与工具数量。
2. 头像兜底：当 Agent 未配置头像或头像加载失败时，展示默认头像。
3. 创建 Agent：在创建弹窗中先完成基础信息，再进行模型设置与工具设置；模型设置位于工具设置上方。
4. 快捷操作：每张卡片支持开始聊天、查看详情、启停、编辑、删除。
5. Config 编辑：创建/编辑弹窗新增 `config` JSON 输入区，初期采用纯 JSON 文本编辑，不引入结构化表单。
6. 工具权限可视化：创建/编辑 Agent 时，工具项显示 `requiredPermissions`，并提供“自动赋权”开关（默认开启），可在勾选工具时自动补齐 `agent.permissions`。
7. 菜单归属：前端导航将“Role”入口挂载到“智能体管理”分组下，统一 Agent 与角色配置入口。
8. 基础信息布局：编辑弹窗中“能力集（逗号分隔）”字段位于“描述”字段下方，便于连续维护职责与能力标签。
9. 详情页（`/agents/:id`）：Tab 为「基础信息 / Session / 日志 / 备忘录」，默认「基础信息」；「基础信息」只读展示基础设置（角色/职级、岗位、创建时间、描述、能力集与 Prompt 折叠查看）、模型（含渠道/API Key/每日 Cost 额度）、技能（标注默认激活）、工具（命名空间），所有 id 解析为名称；头部操作收敛为 `…` 更多操作菜单（编辑 / 交接 / 删除）——编辑复用列表页的编辑抽屉、删除复用二次确认后回列表、交接打开右侧抽屉承载岗位交接（支持 `?tab=handover` 深链自动展开）。

### 1.3 Agent Config 设计（本轮新增）

- 目标：为 Agent 提供统一可扩展配置承载，避免将执行策略硬编码在 prompt。
- 字段：`config`（JSON Object），默认 `{}`，历史数据缺失时按 `{}` 处理。
- 首批命名空间：
  - `execution`：执行通道与模型策略（provider/toolId/endpointRef/modelPolicy）。
  - `budget`：按 `agent + period` 的配额策略（period/limit/unit）。
- 约束：
  - 创建与更新均支持 `config` 入参。
  - 查询接口返回 `config` 原始对象，不做字段裁剪。
  - 后端执行最小结构校验，未知子键允许透传，为后续扩展预留空间。

### 1.4 状态与约束

- Agent 状态：`活跃` / `非活跃`，影响聊天入口可用性。
- 工具选择：白名单模式下，仅可选择当前角色工具权限集中允许的工具。
- 模型密钥：API Key 按模型 provider 过滤，仅展示匹配且活跃的密钥。
- Config 兼容：当 `config` 缺失或为空对象时，不影响历史 Agent 管理与执行流程。
- 角色主数据：由 agents 服务内 `agent_roles` 集合维护，Agent 侧通过 `/agents/roles*` 读取与校验。
- Prompt 可选：`systemPrompt` 允许为空，创建时由后端默认 prompt 兜底；编辑时前端不再强制必填。

---

## 2. 需求追溯

| Plan | Requirement | Development | Fix |
|------|------------|-------------|-----|
| [AGENT_MG_MODEL_SELECTION_FILTER_SORT_PLAN](../plan/AGENT_MG_MODEL_SELECTION_FILTER_SORT_PLAN.md) | [REQ-0005_MODEL_SELECTION_FILTER_SORT](../requirement/REQ-0005_MODEL_SELECTION_FILTER_SORT.md) | [开发记录](../development/REQ-0005_DEVELOPMENT.md) | — |
| [AGENT_MG_AGENT_LIST_FILTER_PERSIST_PLAN](../plan/AGENT_MG_AGENT_LIST_FILTER_PERSIST_PLAN.md) | [REQ-0006_AGENT_LIST_FILTER_PERSIST](../requirement/REQ-0006_AGENT_LIST_FILTER_PERSIST.md) | [开发记录](../development/REQ-0006_DEVELOPMENT.md) | — |
| [SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN](../plan/SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN.md) | [REQ-0007_AGENT_API_KEY](../requirement/REQ-0007_AGENT_API_KEY.md) | [开发记录](../development/REQ-0007_DEVELOPMENT.md) | — |
| [SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN](../plan/SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN.md) | [REQ-0008_HR_AUTO_EVALUATION](../requirement/REQ-0008_HR_AUTO_EVALUATION.md) | [开发记录](../development/REQ-0008_DEVELOPMENT.md) | — |
| [SEAGULL_CP_M5_HANDOVER_PLAN](../plan/SEAGULL_CP_M5_HANDOVER_PLAN.md) | [REQ-0009_AGENT_HANDOVER](../requirement/REQ-0009_AGENT_HANDOVER.md) | [开发记录](../development/REQ-0009_DEVELOPMENT.md) | — |
| [EXCLUSIVE_ASSISTANT_BOT_MANAGEMENT_PLAN](../plan/EXCLUSIVE_ASSISTANT_BOT_MANAGEMENT_PLAN.md) | [REQ-0010_EXCLUSIVE_ASSISTANT_POSITION_TEMPLATE](../requirement/REQ-0010_EXCLUSIVE_ASSISTANT_POSITION_TEMPLATE.md) | [开发记录](../development/REQ-0010_DEVELOPMENT.md) | — |
| | [REQ-0011_AGENT_TIER_4_LEVEL](../requirement/REQ-0011_AGENT_TIER_4_LEVEL.md) | [开发记录](../development/REQ-0011_DEVELOPMENT.md) | — |
| | [REQ-0012_AGENTBOT_TEXT_SEARCH](../requirement/REQ-0012_AGENTBOT_TEXT_SEARCH.md) | [开发记录](../development/REQ-0012_DEVELOPMENT.md) | — |
| [MODEL_CHANNEL_ARCHITECTURE_REFACTOR_PLAN](../plan/MODEL_CHANNEL_ARCHITECTURE_REFACTOR_PLAN.md) | [REQ-001 数据层](../requirement/REQ-0043_DATA_LAYER.md) | — | — |
| | [REQ-002 代理层](../requirement/REQ-0044_PROXY_LAYER.md) | — | — |
| | [REQ-003 服务层](../requirement/REQ-0045_SERVICE_LAYER.md) | — | — |
| | [REQ-004 API 层](../requirement/REQ-0046_API_LAYER.md) | — | — |
| | [REQ-005 前端](../requirement/REQ-0047_FRONTEND.md) | — | — |
| | [REQ-006 清理迁移](../requirement/REQ-0048_CLEANUP.md) | — | — |
| [MODEL_CHANNEL_PROVIDER_MANAGEMENT_OPTIMIZATION_PLAN](../plan/MODEL_CHANNEL_PROVIDER_MANAGEMENT_OPTIMIZATION_PLAN.md) | [REQ-007 同一预设多渠道](../requirement/REQ-0049_MULTI_CHANNEL.md) | — | — |
| | [REQ-008 模型自定义与连通性测试](../requirement/REQ-0050_CUSTOM_MODEL_TEST.md) | — | — |
| | [REQ-009 编辑抽屉化](../requirement/REQ-0051_EDIT_DRAWER.md) | — | — |
| [MODEL_CHANNEL_PROVIDER_UI_COMPLIANCE_PLAN](../plan/MODEL_CHANNEL_PROVIDER_UI_COMPLIANCE_PLAN.md) | [REQ-0130 渠道页 UI 合规重构](../requirement/REQ-0130_PROVIDER_UI_COMPLIANCE.md) | [开发记录](../development/REQ-0130_DEVELOPMENT.md) | — |
| | [REQ-0131 渠道列表分页搜索排序](../requirement/REQ-0131_PROVIDER_LIST_PAGING.md) | [开发记录](../development/REQ-0131_DEVELOPMENT.md) | — |
| [MODEL_CHANNEL_EXTERNAL_CHANNEL_FILTER_PLAN](../plan/MODEL_CHANNEL_EXTERNAL_CHANNEL_FILTER_PLAN.md) | [REQ-0132 模型外部渠道列表接口](../requirement/REQ-0132_MODEL_EXTERNAL_CHANNEL_LIST_API.md) | [开发记录](../development/REQ-0132_DEVELOPMENT.md) | — |
| | [REQ-0133 外部渠道筛选与展示 UI](../requirement/REQ-0133_EXTERNAL_CHANNEL_FILTER_UI.md) | [开发记录](../development/REQ-0133_DEVELOPMENT.md) | — |
| [MODEL_CHANNEL_MODEL_TAXONOMY_PLAN](../plan/MODEL_CHANNEL_MODEL_TAXONOMY_PLAN.md) | [REQ-0134 模型分层后端](../requirement/REQ-0134_MODEL_TAXONOMY_BACKEND.md) | [开发记录](../development/REQ-0134_DEVELOPMENT.md) | — |
| | [REQ-0135 模型分层前端](../requirement/REQ-0135_MODEL_TAXONOMY_FRONTEND.md) | [开发记录](../development/REQ-0135_DEVELOPMENT.md) | — |
| [AGENT_MG_UI_COMPLIANCE_PLAN](../plan/AGENT_MG_UI_COMPLIANCE_PLAN.md) | [REQ-0116_AGENT_BOT_LIST_CARD_REFACTOR](../requirement/REQ-0116_AGENT_BOT_LIST_CARD_REFACTOR.md) | [开发记录](../development/REQ-0116_DEVELOPMENT.md) | — |
| | [REQ-0117_AGENT_EDIT_CREATE_DRAWER_PROMPT](../requirement/REQ-0117_AGENT_EDIT_CREATE_DRAWER_PROMPT.md) | [开发记录](../development/REQ-0117_DEVELOPMENT.md) | — |
| | [REQ-0118_AGENT_MG_SEMANTIC_UI_COMPONENTS](../requirement/REQ-0118_AGENT_MG_SEMANTIC_UI_COMPONENTS.md) | [开发记录](../development/REQ-0118_DEVELOPMENT.md) | — |
| | [REQ-0119_AGENT_DETAIL_BASIC_INFO_TAB](../requirement/REQ-0119_AGENT_DETAIL_BASIC_INFO_TAB.md) | [开发记录](../development/REQ-0119_DEVELOPMENT.md) | — |

---

## 3. 相关文档

### 规划文档 (docs/plan/)

| 文件 | 说明 |
|------|------|
| `AGENT_MANAGEMENT_PERSON_CARD_UI_PLAN.md` | Agent 管理页人物卡片与创建顺序优化计划 |
| `AGENTS_PAGE_SPLIT_REFACTOR_PLAN.md` | Agent 管理页页面拆分重构计划 |
| `AGENT_MG_MODEL_SELECTION_FILTER_SORT_PLAN.md` | Agent 编辑模型选择：按 API Key 供应商过滤并按价格排序 |
| `AGENT_MG_AGENT_LIST_FILTER_PERSIST_PLAN.md` | Agent 列表筛选状态持久化计划 |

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
| `plan/AGENT_CONFIG_JSON_EXTENSION_PLAN.md` | Agent `config` 字段扩展计划 |
| `api/agents-api.md` | Agent 创建/更新/查询接口口径 |
| `technical/OPENCODE_EI_DATA_LAYER_TECHNICAL_DESIGN.md` | OpenCode 门禁与配额前置校验约束 |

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
