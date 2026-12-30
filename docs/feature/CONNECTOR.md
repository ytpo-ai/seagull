# Connector（外部 Agent 接入）

> 独立功能模块：Seagull 与外部 agent 工具（Pi / OpenCode / Codex / DeepSeek Harness）之间的接入层。
> 上游产品文档：[CONNECTOR_CLIENT_AND_GATEWAY](../product/CONNECTOR_CLIENT_AND_GATEWAY.md) · [DECISIONS D-033](../product/DECISIONS.md)

## 需求追溯

| Plan | Requirement | Development | Fix |
|------|-------------|-------------|-----|
| [SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN](../plan/SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN.md) | [REQ-001 AgentConnector SPI + registry + internal](../requirement/REQ-0013_AGENT_CONNECTOR_SPI.md) | [开发记录](../development/REQ-0013_DEVELOPMENT.md) | — |
| | [REQ-002 LLM Proxy 8 步流水线](../requirement/REQ-0014_LLM_PROXY.md) | [开发记录](../development/REQ-0014_DEVELOPMENT.md) | — |
| | [REQ-0007 Agent API Key（agent 级长期凭证）](../requirement/REQ-0007_AGENT_API_KEY.md) | [开发记录](../development/REQ-0007_DEVELOPMENT.md) | — |
| [SEAGULL_CP_M3_EVENT_INGESTION_PLAN](../plan/SEAGULL_CP_M3_EVENT_INGESTION_PLAN.md) | [REQ-003 Connector Session + Context 端点](../requirement/REQ-0015_CONNECTOR_SESSION_CONTEXT.md) | [开发记录](../development/REQ-0015_DEVELOPMENT.md) | — |
| | [REQ-004 SDK 事件上报](../requirement/REQ-0016_SDK_EVENT_INGESTION.md) | [开发记录](../development/REQ-0016_DEVELOPMENT.md) | — |
| [SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN](../plan/SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN.md)（revoked） | [REQ-006 领取端点 + claim 租约](../requirement/REQ-0018_TASK_CLAIM_ENDPOINT.md)（revoked） | — | — |
| | [REQ-007 ConnectorHarness + ConnectorDaemon](../requirement/REQ-0019_CONNECTOR_HARNESS_DAEMON.md)（revoked） | — | — |
| | [REQ-008 cli-headless spawn + 进程生命周期](../requirement/REQ-0020_CLI_LAUNCH_LIFECYCLE.md)（revoked） | — | — |
| [SEAGULL_CP_M4B_REPLAN_ROCK_PLAN](../plan/SEAGULL_CP_M4B_REPLAN_ROCK_PLAN.md) | [REQ-0024 Rock 本地闭环（含本地 bot 管理 UI + 多 provider LLM + 本地可观测面板）](../requirement/REQ-0024_ROCK_LOCAL_LOOP.md)（in-progress：待宿主机手动 boot 验证） | [开发记录](../development/REQ-0024_DEVELOPMENT.md) | — |
| | [REQ-0025 认领模型 + ConnectorGateway](../requirement/REQ-0025_SEAT_CLAIM_GATEWAY.md)（done） | [开发记录](../development/REQ-0025_DEVELOPMENT.md) | — |
| | [REQ-0026 事件接口改造 + 端到端联调](../requirement/REQ-0026_EVENT_PROVENANCE_E2E.md)（done） | [开发记录](../development/REQ-0026_DEVELOPMENT.md) | — |
| | [REQ-0027 LLM 中转](../requirement/REQ-0027_LLM_RELAY.md)（done） | [开发记录](../development/REQ-0027_DEVELOPMENT.md) | — |
| [CONNECTOR_UI_KEY_AND_CLAIM_PLAN](../plan/CONNECTOR_UI_KEY_AND_CLAIM_PLAN.md) | [REQ-0028 Web UI：Connector Key + 认领交互](../requirement/REQ-0028_UI_KEY_AND_CLAIM.md)（in-progress） | [开发记录](../development/REQ-0028_DEVELOPMENT.md) | — |
| [ROCK_CONSOLE_UI_REFACTOR_PLAN](../plan/ROCK_CONSOLE_UI_REFACTOR_PLAN.md) | [REQ-0029 Rock 控制台导航壳](../requirement/REQ-0029_ROCK_CONSOLE_SHELL.md)（done） | [开发记录](../development/REQ-0029_DEVELOPMENT.md) | — |
| | [REQ-0030 Rock 控制台面板](../requirement/REQ-0030_ROCK_CONSOLE_PANELS.md)（done） | — | — |
| | [REQ-0031 Rock 概览与任务](../requirement/REQ-0031_ROCK_OVERVIEW_TASK.md)（done） | — | — |
| [ROCK_ONBOARDING_BOT_MGMT_PLAN](../plan/ROCK_ONBOARDING_BOT_MGMT_PLAN.md) | [REQ-0032 bot 管理统一清单](../requirement/REQ-0032_BOT_MGMT_UNIFIED.md)（done） | [开发记录](../development/REQ-0032_DEVELOPMENT.md) | — |
| | [REQ-0033 专属助理会话 UI](../requirement/REQ-0033_ASSISTANT_SESSION_UI.md)（done） | — | — |
| | [REQ-0034 专属助理 preset + 入职 skill](../requirement/REQ-0034_ASSISTANT_PRESET_SKILL.md)（in-progress：待助手会话→agentBotId 桥接） | [开发记录](../development/REQ-0034_DEVELOPMENT.md) | — |
| | [REQ-0035 Seagull 自动分配](../requirement/REQ-0035_SEAGULL_AUTO_ASSIGN.md)（done） | [开发记录](../development/REQ-0035_DEVELOPMENT.md) | — |
| | [REQ-0036 Rock 首次启动添加 key](../requirement/REQ-0036_ROCK_ONBOARDING_KEY.md)（done） | [开发记录](../development/REQ-0036_DEVELOPMENT.md) | — |
| [ROCK_TASK_CARD_EXECUTE_PLAN](../plan/ROCK_TASK_CARD_EXECUTE_PLAN.md) | [REQ-0037 任务卡片化 + 执行流](../requirement/REQ-0037_TASK_CARD_EXECUTE.md)（done） | [开发记录](../development/REQ-0037_DEVELOPMENT.md) | — |
| | [REQ-0038 会话拉起 + 外部工具委派 + 事件回流](../requirement/REQ-0038_SESSION_LAUNCH_EVENT_FLOW.md)（in-progress） | [开发记录](../development/REQ-0038_DEVELOPMENT.md) | — |
| [CONNECTOR_LLM_PROXY_RESPONSES_PLAN](../plan/CONNECTOR_LLM_PROXY_RESPONSES_PLAN.md) | [REQ-0039 Responses 端点基础（纯文本）](../requirement/REQ-0039_LLM_PROXY_RESPONSES.md)（in-review） | [开发记录](../development/REQ-0039_DEVELOPMENT.md) | — |
| | [REQ-0040 Responses 工具往返](../requirement/REQ-0040_RESPONSES_TOOL_ROUNDTRIP.md)（in-review） | [开发记录](../development/REQ-0040_DEVELOPMENT.md) | — |
| [TASK_QUEUE_INTERACTION_EVENT_PLAN](../plan/TASK_QUEUE_INTERACTION_EVENT_PLAN.md) | [REQ-0059 rock 本地持久化 + 展示 agent tool 工作记录](../requirement/REQ-0059_ROCK_WORK_RECORD.md)（in-progress） | — | — |
| [TASK_MANAGEMENT_P0_PLAN](../plan/TASK_MANAGEMENT_P0_PLAN.md) | [REQ-0062 rock 执行失败不静默](../requirement/REQ-0062_ROCK_RUN_FAILURE.md)（done） | — | — |
| [TASK_MANAGEMENT_UI_REWRITE_PLAN](../plan/TASK_MANAGEMENT_UI_REWRITE_PLAN.md) | [REQ-0069 Rock 端补齐（状态/本地化/事件/闭环）](../requirement/REQ-0069_ROCK_UI_POLISH.md) | [开发记录](../development/REQ-0069_DEVELOPMENT.md) | — |
| [TASK_MANAGEMENT_ENHANCEMENT_PLAN](../plan/TASK_MANAGEMENT_ENHANCEMENT_PLAN.md) | [REQ-0071 Rock 执行可观测性](../requirement/REQ-0071_ROCK_OBSERVABILITY.md) | [开发记录](../development/REQ-0071_DEVELOPMENT.md) | — |
| [ROCK_TASK_ARCHIVE_PLAN](../plan/ROCK_TASK_ARCHIVE_PLAN.md) | [REQ-0072 Rock 本地工作空间](../requirement/REQ-0072_ROCK_WORKSPACE.md) | [开发记录](../development/REQ-0072_DEVELOPMENT.md) | — |
| | [REQ-0073 每任务 JSONL 归档 + 任务回执 skill](../requirement/REQ-0073_TASK_JSONL_ARCHIVE.md) | [开发记录](../development/REQ-0073_DEVELOPMENT.md) | — |
| | [REQ-0074 当前/历史双 Tab + 历史本地渲染](../requirement/REQ-0074_TASK_HISTORY_UI.md) | [开发记录](../development/REQ-0074_DEVELOPMENT.md) | — |
| | [REQ-0077 任务归档持久索引](../requirement/REQ-0077_ARCHIVE_INDEX.md) | — | — |
| | [REQ-0224 工作区/数据目录锚点重构](../requirement/REQ-0224_ROCK_WORKSPACE_ANCHOR.md)（in-review） | [开发记录](../development/REQ-0224_DEVELOPMENT.md) | — |
| [ROCK_MANAGEMENT_PLAN](../plan/ROCK_MANAGEMENT_PLAN.md) | [REQ-0078 Rock 心跳与在线状态](../requirement/REQ-0078_ROCK_HEARTBEAT.md)（in-progress） | — | — |
| | [REQ-0079 Rock 管理（key name + 会话关联 + 卡片页）](../requirement/REQ-0079_ROCK_MANAGEMENT.md)（in-progress） | — | — |
| [ROCK_ONBOARDING_WIZARD_PLAN](../plan/ROCK_ONBOARDING_WIZARD_PLAN.md) | [REQ-0075 Rock onboarding 分步向导收尾](../requirement/REQ-0075_ROCK_ONBOARDING_WIZARD.md) | [开发记录](../development/REQ-0075_DEVELOPMENT.md) | — |
| [ROCK_TASK_RECEIPT_SKILL_PLAN](../plan/ROCK_TASK_RECEIPT_SKILL_PLAN.md) | [REQ-0076 任务回执 skill 化 + 自动绑定 agent bot](../requirement/REQ-0076_ROCK_TASK_RECEIPT_SKILL.md) | [开发记录](../development/REQ-0076_DEVELOPMENT.md) | — |
| [ROCK_PROJECT_WORKSPACE_PLAN](../plan/ROCK_PROJECT_WORKSPACE_PLAN.md) | [REQ-0080 项目 slug + 会话落项目工作区](../requirement/REQ-0080_PROJECT_SLUG_WORKSPACE.md) | [开发记录](../development/REQ-0080_DEVELOPMENT.md) | — |
| [ROCK_DSH_AGENT_TOOL_PLAN](../plan/ROCK_DSH_AGENT_TOOL_PLAN.md) | [REQ-0081 Rock 接入 DSH 作为 agent 工具](../requirement/REQ-0081_ROCK_DSH_AGENT_TOOL.md)（in-progress） | — | — |
| [ROCK_CODEX_DAEMON_TRANSPORT_PLAN](../plan/ROCK_CODEX_DAEMON_TRANSPORT_PLAN.md) | [REQ-0082 Rock codex daemon socket 传输](../requirement/REQ-0082_ROCK_CODEX_DAEMON_TRANSPORT.md)（done） | [开发记录](../development/REQ-0082_DEVELOPMENT.md) | — |
| [ROCK_OPENCODE_WORKER_PLAN](../plan/ROCK_OPENCODE_WORKER_PLAN.md) | [REQ-0089 Rock 接入 opencode v2 作为 agent 工具](../requirement/REQ-0089_ROCK_OPENCODE_WORKER.md)（done） | [开发记录](../development/REQ-0089_DEVELOPMENT.md) | — |
| [ROCK_DSH_WORKER_PLAN](../plan/ROCK_DSH_WORKER_PLAN.md) | [REQ-0090 Rock 复用 dsh web Remote API 作为 DSH 常驻执行后端](../requirement/REQ-0090_ROCK_DSH_WORKER.md)（done） | [开发记录](../development/REQ-0090_DEVELOPMENT.md) | — |
| [ROCK_BOT_CARD_INFO_AND_INTERACTION_PLAN](../plan/ROCK_BOT_CARD_INFO_AND_INTERACTION_PLAN.md) | [REQ-0083 bot 卡片补「模型 / 所属项目」](../requirement/REQ-0083_BOT_CARD_MODEL_PROJECT.md)（done） | [开发记录](../development/REQ-0083_DEVELOPMENT.md) | — |
| | [REQ-0084 云端 bot 重绑执行器规则](../requirement/REQ-0084_CLOUD_BOT_REBIND_RULE.md)（done） | [开发记录](../development/REQ-0084_DEVELOPMENT.md) | — |
| | [REQ-0085 bot 操作失败反馈](../requirement/REQ-0085_BOT_ACTION_FAILURE_FEEDBACK.md)（done） | [开发记录](../development/REQ-0085_DEVELOPMENT.md) | — |
| | [REQ-0086 本地 bot 编辑入口](../requirement/REQ-0086_LOCAL_BOT_EDIT.md)（done） | [开发记录](../development/REQ-0086_DEVELOPMENT.md) | — |
| | [REQ-0087 bot 列表搜索 / 来源筛选](../requirement/REQ-0087_BOT_LIST_SEARCH_FILTER.md)（done） | [开发记录](../development/REQ-0087_DEVELOPMENT.md) | — |
| | [REQ-0088 UI 规则合规修复](../requirement/REQ-0088_ROCK_BOT_UI_COMPLIANCE.md)（done） | [开发记录](../development/REQ-0088_DEVELOPMENT.md) | — |
| [ROCK_BOT_LLM_PROXY_DRAWER_PLAN](../plan/ROCK_BOT_LLM_PROXY_DRAWER_PLAN.md) | [REQ-0104 bot 卡片 LLM代理抽屉 + relay 本地鉴权](../requirement/REQ-0104_BOT_LLM_PROXY_DRAWER.md)（in-progress） | — | — |
| [ROCK_RUNNER_PROBE_LLM_PLAN](../plan/ROCK_RUNNER_PROBE_LLM_PLAN.md) | [REQ-0091 执行器「安装 + 启动」状态模型与专属助理 LLM 探测服务](../requirement/REQ-0091_ROCK_RUNNER_LLM_PROBE.md)（draft） | — | — |
| | [REQ-0092 执行器管理面板 UI 重构 + LLM 运行过程展示](../requirement/REQ-0092_ROCK_RUNNER_PROBE_UI.md)（draft） | — | — |
| [ROCK_RUNNER_DEBUG_PLAN](../plan/ROCK_RUNNER_DEBUG_PLAN.md) | [REQ-0100 执行器「调试」按钮 + 专属助理单工具 LLM 调试循环](../requirement/REQ-0100_ROCK_RUNNER_DEBUG.md)（in-review） | [开发记录](../development/REQ-0100_DEVELOPMENT.md) | — |
| [LLM_PROXY_SESSION_PERSISTENCE_PLAN](../plan/LLM_PROXY_SESSION_PERSISTENCE_PLAN.md) | [REQ-0111 LLM Proxy 会话持久化到 agent_sessions（与 Rock 同 session id）](../requirement/REQ-0111_LLM_PROXY_SESSION_PERSISTENCE.md)（draft） | — | — |
| [ROCK_LLM_RELAY_FORWARD_LOG_PLAN](../plan/ROCK_LLM_RELAY_FORWARD_LOG_PLAN.md) | [REQ-0112 rock-llm-relay 转发日志（模型映射 + 双 session id，本地落盘 + Logs 页展示）](../requirement/REQ-0112_ROCK_LLM_RELAY_FORWARD_LOG.md)（in-progress） | — | — |
| [ROCK_LOG_PAGE_STATS_UI_PLAN](../plan/ROCK_LOG_PAGE_STATS_UI_PLAN.md) | [REQ-0123 Rock Log 页对齐 DSH 统计风格（Tab + 无限滚动 + 统计表格）+ 转发日志数据增强（bot 名 / 工具来源 / 用时 + 完整历史）](../requirement/REQ-0123_ROCK_LOG_PAGE_STATS_UI.md)（draft） | — | — |
| [ROCK_BOT_DEPLOY_UI_PLAN](../plan/ROCK_BOT_DEPLOY_UI_PLAN.md) | [REQ-0113 bot 部署能力（部署状态 + 后端触发 + 助理执行 + skill + dsh token）](../requirement/REQ-0113_ROCK_BOT_DEPLOY.md)（draft） | — | — |
| | [REQ-0114 bot 部署 UI（部署按钮 + 一键部署 + 单卡部署）](../requirement/REQ-0114_ROCK_BOT_DEPLOY_UI.md)（draft） | — | — |
| [ROCK_CONNECTION_CONFIG_PLAN](../plan/ROCK_CONNECTION_CONFIG_PLAN.md) | [REQ-0105 执行器连接配置（url + token）](../requirement/REQ-0105_ROCK_CONNECTION_CONFIG.md)（in-review） | — | — |
| [ROCK_TOOL_CONFIG_UNIFY_PLAN](../plan/ROCK_TOOL_CONFIG_UNIFY_PLAN.md) | [REQ-0115 执行器统一配置编辑（clientType/rootDir/startupCommand）+ 检测回填 + 连接文件热加载](../requirement/REQ-0115_ROCK_TOOL_CONFIG_UNIFY.md)（in-progress） | — | — |
| [ROCK_BOT_MANAGER_UI_ALIGN_PLAN](../plan/ROCK_BOT_MANAGER_UI_ALIGN_PLAN.md) | [REQ-0120 bot 默认不绑定执行后端](../requirement/REQ-0120_BOT_UNBOUND_DEFAULT.md)（in-review） | [开发记录](../development/REQ-0121_DEVELOPMENT.md) | — |
| | [REQ-0121 Rock bot 卡片对齐 Seagull 布局 + 卡片动作矩阵](../requirement/REQ-0121_ROCK_BOT_CARD_ALIGN.md)（in-review） | [开发记录](../development/REQ-0121_DEVELOPMENT.md) | — |
| | [REQ-0122 Rock bot 详情抽屉（基础信息 + 全部操作）](../requirement/REQ-0122_ROCK_BOT_DETAIL_DRAWER.md)（in-review） | [开发记录](../development/REQ-0121_DEVELOPMENT.md) | — |
| [ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN](../plan/ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN.md) | [REQ-0108 专属助理 skill 分层 + 默认激活管理](../requirement/REQ-0108_ASSISTANT_SKILL_LAYERING.md)（in-review） | [开发记录](../development/REQ-0108_DEVELOPMENT.md) | — |
| | [REQ-0109 skill 动态检索工具与端点](../requirement/REQ-0109_SKILL_RETRIEVAL_TOOL.md)（in-review） | [开发记录](../development/REQ-0109_DEVELOPMENT.md) | — |
| | [REQ-0110 Rock 入口自然语言化 + onboarding todo UI](../requirement/REQ-0110_ROCK_NATURAL_ENTRY_TODO.md)（in-review） | [开发记录](../development/REQ-0110_DEVELOPMENT.md) | — |
| [LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN](../plan/LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN.md) | [REQ-0124 协议枚举 + 渠道多协议 endpoints](../requirement/REQ-0124_LLM_PROTOCOL_ENDPOINTS.md)（done） | — | — |
| | [REQ-0125 agent bot wireProtocol + relay 协议透传 + 协议显示](../requirement/REQ-0125_AGENT_WIRE_PROTOCOL_RELAY.md)（done） | — | — |
| | [REQ-0126 Proxy 多协议入站（anthropic/responses/chat 兜底）](../requirement/REQ-0126_LLM_PROXY_MULTI_PROTOCOL_INBOUND.md)（done） | [开发记录](../development/REQ-0126_DEVELOPMENT.md) | — |
| | [REQ-0127 Proxy 出站透传优先 + 翻译矩阵](../requirement/REQ-0127_LLM_PROXY_PROTOCOL_PASSTHROUGH.md)（done） | — | — |
| | [REQ-0128 会话/单步骤 usage 统一](../requirement/REQ-0128_PROTOCOL_USAGE_SESSION.md)（done） | — | — |
| | [REQ-0129 协议下放前端展示/选择 + 部署 skill 落地](../requirement/REQ-0129_PROTOCOL_UI_DEPLOY.md)（done） | [开发记录](../development/REQ-0129_DEVELOPMENT.md) | — |
| [SEAGULL_LLM_LOGS_PAGE_PLAN](../plan/SEAGULL_LLM_LOGS_PAGE_PLAN.md) | [REQ-0136 LLM 日志页（llm_log 全局 bot 转发日志 + 查询页）](../requirement/REQ-0136_LLM_LOG_PAGE.md)（in-review） | [开发记录](../development/REQ-0136_DEVELOPMENT.md) | — |
| [ROCK_TOOL_SERVICE_STATUS_PLAN](../plan/ROCK_TOOL_SERVICE_STATUS_PLAN.md) | [REQ-0140 Rock 外部工具服务状态周期探测 + 本地面板展示](../requirement/REQ-0140_ROCK_TOOL_SERVICE_PROBE.md)（draft） | — | — |
| | [REQ-0141 外部工具服务状态上报 Seagull + 云端存储](../requirement/REQ-0141_TOOL_SERVICE_STATUS_REPORT.md)（draft） | — | — |
| [BOT_CHANNEL_PROTOCOL_DISPLAY_PLAN](../plan/BOT_CHANNEL_PROTOCOL_DISPLAY_PLAN.md) | [REQ-0143 Bot 绑定渠道支持协议展示（Seagull 详情 + Rock 详情 + Rock LLM 代理）](../requirement/REQ-0143_BOT_CHANNEL_PROTOCOL_DISPLAY.md)（in-progress） | [开发记录](../development/REQ-0143_DEVELOPMENT.md) | — |
| [ROCK_BOT_REFRESH_AND_MODEL_CHANGE_PLAN](../plan/ROCK_BOT_REFRESH_AND_MODEL_CHANGE_PLAN.md) | [REQ-0144 Rock bot 管理页刷新 + 模型变化提示 + 重新部署写新模型](../requirement/REQ-0144_ROCK_BOT_REFRESH_MODEL_CHANGE.md)（done） | [开发记录](../development/REQ-0144_DEVELOPMENT.md) | — |
| [ASSISTANT_LLM_PROTOCOL_PRIORITY_PLAN](../plan/ASSISTANT_LLM_PROTOCOL_PRIORITY_PLAN.md) | [REQ-0145 Rock cloud-llm-adapter 协议感知路由（检测 + 优先级 + 三协议翻译）](../requirement/REQ-0145_ASSISTANT_LLM_PROTOCOL_PRIORITY.md)（done） | [开发记录](../development/REQ-0145_DEVELOPMENT.md) | — |
| [ROCK_LOG_PAGE_REFRESH_FILTER_ADAPTER_PLAN](../plan/ROCK_LOG_PAGE_REFRESH_FILTER_ADAPTER_PLAN.md) | [REQ-0146 Rock 日志页刷新 + Bot 筛选 + 每页条数设置，新增 llm-adapter 请求日志 Tab](../requirement/REQ-0146_ROCK_LOG_REFRESH_FILTER_ADAPTER.md)（in-review） | — | — |
| [ROCK_LLM_SESSION_ID_PASSTHROUGH_PLAN](../plan/ROCK_LLM_SESSION_ID_PASSTHROUGH_PLAN.md) | [REQ-0147 LLM 会话 id 透传主干（改名 + relay 转发 + Seagull 归并 + adapter 带头）](../requirement/REQ-0147_LLM_SESSION_ID_PASSTHROUGH.md)（done） | [开发记录](../development/REQ-0147_DEVELOPMENT.md) | — |
| | [REQ-0148 父会话 id 下发给外部执行器（subagent 注入 + 子执行器覆盖）](../requirement/REQ-0148_PARENT_SESSION_INJECT.md)（done） | [开发记录](../development/REQ-0148_DEVELOPMENT.md) | — |
| [LLM_LOGS_PAGE_UI_COMPLIANCE_PLAN](../plan/LLM_LOGS_PAGE_UI_COMPLIANCE_PLAN.md) | [REQ-0149 LLM 日志查询增强（employeeName/connectorName 回填 + sort）](../requirement/REQ-0149_LLM_LOG_QUERY_ENRICHMENT.md)（done） | [开发记录](../development/REQ-0149_DEVELOPMENT.md) | — |
| | [REQ-0150 LLM 日志页 UI 合规重构（select/合并列/排序/四态）+ UI.md 规则](../requirement/REQ-0150_LLM_LOGS_PAGE_UI_COMPLIANCE.md)（done） | [开发记录](../development/REQ-0150_DEVELOPMENT.md) | — |
| [ROCK_PROJECT_MANAGEMENT_PLAN](../plan/ROCK_PROJECT_MANAGEMENT_PLAN.md) | [REQ-0154 Rock 项目管理页 + 项目本地目录自定义](../requirement/REQ-0154_ROCK_PROJECT_MANAGEMENT.md)（in-review） | [开发记录](../development/REQ-0154_DEVELOPMENT.md) | — |
| [ROCK_CLIENT_OPTIMIZATION_PLAN](../plan/ROCK_CLIENT_OPTIMIZATION_PLAN.md) | [REQ-0158 任务归档目录 tasks → .tasks + 启动迁移](../requirement/REQ-0158_ROCK_TASK_ARCHIVE_DOT_TASKS.md)（in-review） | [开发记录](../development/REQ-0158_DEVELOPMENT.md) | — |
| | [REQ-0159 connector key 设置页可修改](../requirement/REQ-0159_ROCK_CONNECTOR_KEY_SETTINGS_EDIT.md)（in-review） | [开发记录](../development/REQ-0159_DEVELOPMENT.md) | — |
| | [REQ-0160 抑制 deepseek 模型 listing 与添加模型提示](../requirement/REQ-0160_ROCK_DEEPSEEK_LISTING_SUPPRESS.md)（in-review） | [开发记录](../development/REQ-0160_DEVELOPMENT.md) | — |
| [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) | [REQ-0165 项目权限模型（成员 + bot 角色 + 绑定约束）](../requirement/REQ-0165_PROJECT_MEMBER_BOT_ROLE.md)（done） | [开发记录](../development/REQ-0165_DEVELOPMENT.md) | — |
| | [REQ-0166 `sk-agent-*` AES-256-GCM 改造 + 明文恢复](../requirement/REQ-0166_AGENT_KEY_AES.md)（done） | [开发记录](../development/REQ-0166_DEVELOPMENT.md) | — |
| | [REQ-0167 网关 bot/project 双 key 鉴权分支](../requirement/REQ-0167_GATEWAY_BOT_PROJECT_KEY.md)（done） | [开发记录](../development/REQ-0167_DEVELOPMENT.md) | — |
| | [REQ-0171 Rock 部署弹窗（不主动部署 MCP）](../requirement/REQ-0171_ROCK_DEPLOY_MCP_DIALOG.md)（done） | [开发记录](../development/REQ-0171_DEVELOPMENT.md) | — |
| [SEAGULL_MCP_SERVER_PLAN](../plan/SEAGULL_MCP_SERVER_PLAN.md) | [REQ-0174 Seagull MCP Server（`/api/v1/mcp` 端点 + tools/list + tools/call）](../requirement/REQ-0174_SEAGULL_MCP_SERVER.md)（done） | [开发记录](../development/REQ-0174_DEVELOPMENT.md) | — |
| | [REQ-0175 Rock 部署写 MCP 配置（bot key 供应 + 拉取注入 + skill 更新）](../requirement/REQ-0175_ROCK_DEPLOY_MCP_CONFIG.md)（done） | [开发记录](../development/REQ-0175_DEVELOPMENT.md) | — |
| [SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN](../plan/SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN.md) | [REQ-0208 Rock 部署 bot 时安装「部署到执行Agent」skill（拉取 bot 部署清单 + 注入部署任务）](../requirement/REQ-0208_ROCK_DEPLOY_EXECUTOR_SKILLS.md)（draft） | [待创建](../development/REQ-0208_DEVELOPMENT.md) | — |
| [CONNECTOR_KEY_UX_OPTIMIZATION_PLAN](../plan/CONNECTOR_KEY_UX_OPTIMIZATION_PLAN.md) | [REQ-0219 Connector Key 创建弹窗两步流程](../requirement/REQ-0219_CONNECTOR_KEY_CREATE_MODAL.md)（done） | [开发记录](../development/REQ-0219_DEVELOPMENT.md) | — |
| | [REQ-0220 Key 展示格式 sk-{category}-{后四位}（Seagull）](../requirement/REQ-0220_KEY_DISPLAY_LAST4.md)（done） | [开发记录](../development/REQ-0220_DEVELOPMENT.md) | — |
| | [REQ-0221 Rock 连接器编辑页 key 展示格式](../requirement/REQ-0221_ROCK_KEY_DISPLAY_LAST4.md)（done） | [开发记录](../development/REQ-0221_DEVELOPMENT.md) | — |
| [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md) | [REQ-0225 Agent Session 轨迹一步到位入库](../requirement/REQ-0225_SESSION_TRACE_INGESTION.md)（done） | [开发记录](../development/REQ-0225_DEVELOPMENT.md) | — |
| | [REQ-0226 cloud-llm-adapter 会话内容完整收集](../requirement/REQ-0226_CLOUD_LLM_ADAPTER_SESSION_CONTENT.md)（done） | [开发记录](../development/REQ-0226_DEVELOPMENT.md) | — |
| | [REQ-0227 执行器 sessionId 缺失时 relay 指纹补全（首条消息 hash + 首条回复 hash + 水位判定，id rock-relay-{UUID}）](../requirement/REQ-0227_RELAY_SESSION_FINGERPRINT.md)（done） | [开发记录](../development/REQ-0227_DEVELOPMENT.md) | — |
| [AGENT_BOT_CLAIM_UNBIND_PLAN](../plan/AGENT_BOT_CLAIM_UNBIND_PLAN.md) | [REQ-0279 Bot 是否可认领 / 是否可解绑](../requirement/REQ-0279_BOT_CLAIM_UNBIND_ATTRIBUTES.md)（in-review） | [开发记录](../development/REQ-0279_DEVELOPMENT.md) | — |

## 1. 功能设计

### 1.1 目标

- 让外部 agent 工具（Pi / OpenCode / Codex / DSH）以 seagull 注册的 agent 身份接入并执行任务。
- 通过本地 **Rock（ConnectorClient）** 承载认领的 agent bot，调度本地工具执行；通过云端 **ConnectorGateway** 接收上报、反向推送任务、下发认领关系。
- 统一 LLM 通路（走云端 LLM Proxy）+ 事件回流（走 M3 事件 schema，经 Rock 转发）。

> **工具 / MCP 鉴权（2026-12-15 收敛）**：外部 agent 调用 Seagull 工具只能使用 bot key（`Authorization: Bearer sk-agent-*`）；`POST /api/tools/:id/execute` 与 `POST /api/v1/mcp` 均拒绝 project key（`sk-proj-*`）和内部 HMAC 上下文。Rock 通过 `POST /v1/bots/:agentBotId/mcp-key`（connector key 鉴权）为 bot 获取 bot key，见 [SEAGULL_MCP_SERVER_CONTRACT](../technical/SEAGULL_MCP_SERVER_CONTRACT.MD) 与 [AUTH_CREDENTIAL_LAYERS](../guide/AUTH_CREDENTIAL_LAYERS.MD)。

### 1.2 核心概念

| 概念 | 含义 | 位置 |
|---|---|---|
| **agent bot** | Seagull 注册的虚拟席位（无执行能力） | 云端 |
| **认领（claim）** | 员工排他认领 agent bot（D-033） | 云端 |
| **Rock（ConnectorClient）** | 员工工作台，基于 **DeepSeek Harness（DSH）fork 二次开发**（`workspace/rock/` 独立仓库） | 本地 |
| **ConnectorGateway** | 云端网关（接收上报 + 反向推送 + 下发认领） | 云端 |
| **agent 工具** | Codex / DSH / opencode 等真实执行引擎（常驻 daemon / server，经 socket / REST / HTTP 委派，非 spawn 子进程） | 本地 |

### 1.2.1 认领与解绑规则（REQ-0279）

- **是否可认领（`claimable`）**：bot 级开关，默认 `true`；`claimable=false` 时后端拒绝认领（403）且前端不展示认领入口，仅系统管理员可在管理页编辑弹窗修改。
- **创建者默认绑定**：非管理员创建的 bot 记录 `createdBy`，自动生成 `boundBy='creator'` 的认领记录；该认领不可释放（release 返回 403）。
- **可解绑（派生属性）**：认领关系存在两类不可解绑原因——`creator-bound`（创建者默认绑定）与 `has-session-history`（`connector_sessions` / `agent_sessions` / `llm_logs` 任一存在）。`claims` 接口返回 `boundBy / canUnbind / unbindBlockers`。
- **工作交接**：不可解绑的 bot 可经 `POST /connectors/claims/:agentBotId/handoff` 交接给其他员工（管理员可指定 `fromEmployeeId` 代交接）；交接后 `boundBy` 重置为 `claim`。

### 1.3 数据流

```
任务 → owner=agentBot → 认领员工 → Rock（本地）→ 委派常驻执行后端 → 事件回流
                                                        │
                       LLM 调用 → 云端 LLM Proxy（记忆/额度/路由）
```

执行后端按 `toolType` 绑定为常驻 daemon/server，非 spawn 子进程：

| toolType | 传输 | 常驻面 |
|---|---|---|
| codex | unix socket（daemon 控制 socket，JSON-RPC） | codex app-server daemon |
| dsh | HTTP unary（Typert Remote API，token→cookie） | 已运行的 `dsh web` Host |
| opencode | HTTP REST（Basic 鉴权） | opencode v2 本地 server |

> 详细接入契约见 `docs/technical/ROCK_CODEX_DAEMON_ACCESS.MD` / `ROCK_DSH_ACCESS.MD` / `ROCK_OPENCODE_ACCESS.MD` / `ROCK_DSH_WEB_REMOTE_API.MD`。

### 1.4 数据结构（规划）

| 集合 | 说明 |
|------|------|
| `connector_sessions` | 连接会话（M2，已实现） |
| `connector_events` | 事件（M3，已实现，将扩展溯源字段） |
| `agent_api_keys` | agent 级长期 key（M2，已实现） |
| `seat_claims` | agent bot ↔ 员工认领关系（D-033，待实现） |
| `work_items` | 工作队列条目（M4a，已实现） |

## 2. 相关文档

- 产品：`docs/product/CONNECTOR_CLIENT_AND_GATEWAY.md`（Rock/Gateway 功能 + 认领模型）
- 入职流程：[ROCK_ONBOARDING](./ROCK_ONBOARDING.md)（key → workspace → 专属助理引导）
- 技术：`docs/technical/AGENT_CONNECTOR_PROTOCOL.MD`（接入协议）· `docs/technical/EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD`（任务获取/启动，v6）· 执行后端接入 `ROCK_CODEX_DAEMON_ACCESS.MD` / `ROCK_DSH_ACCESS.MD` / `ROCK_OPENCODE_ACCESS.MD` / `ROCK_DSH_WEB_REMOTE_API.MD`
- 计划：`docs/plan/SEAGULL_CONTROL_PLANE_PLAN.md`（roadmap）· `docs/plan/SEAGULL_CP_M4B_REPLAN_ROCK_PLAN.md`（Rock 重规划）

## 3. 相关代码文件

- 后端：`app/backend/apps/agents/src/modules/connectors/`（connector-session / llm-proxy / connector-event / connector-registry / internal）
- Rock（独立仓库）：`workspace/rock/`（基于 DeepSeek Harness（DSH）fork 二次开发 = DSH 本体 + `packages/rock/*` Rock 专属插件 + `packages/subagent/subagent-*` 外部执行器委托器）
