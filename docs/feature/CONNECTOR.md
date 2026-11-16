# Connector（外部 Agent 接入）

> 独立功能模块：Seagull 与外部 agent 工具（Pi / OpenCode / Codex / DeepSeek Harness）之间的接入层。
> 上游产品文档：[CONNECTOR_CLIENT_AND_GATEWAY](../product/CONNECTOR_CLIENT_AND_GATEWAY.md) · [DECISIONS D-033](../product/DECISIONS.md)

## 需求追溯

| Plan | Requirement | Development | Fix |
|------|-------------|-------------|-----|
| [SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN](../plan/SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN.md) | [REQ-001 AgentConnector SPI + registry + internal](../requirement/AGENT_RUNTIME_REQ-001_AGENT_CONNECTOR_SPI.md) | [开发记录](../development/AGENT_RUNTIME_REQ-001_DEVELOPMENT.md) | — |
| | [REQ-002 LLM Proxy 8 步流水线](../requirement/AGENT_RUNTIME_REQ-002_LLM_PROXY.md) | [开发记录](../development/AGENT_RUNTIME_REQ-002_DEVELOPMENT.md) | — |
| [SEAGULL_CP_M3_EVENT_INGESTION_PLAN](../plan/SEAGULL_CP_M3_EVENT_INGESTION_PLAN.md) | [REQ-003 Connector Session + Context 端点](../requirement/AGENT_RUNTIME_REQ-003_CONNECTOR_SESSION_CONTEXT.md) | [开发记录](../development/AGENT_RUNTIME_REQ-003_DEVELOPMENT.md) | — |
| | [REQ-004 SDK 事件上报](../requirement/AGENT_RUNTIME_REQ-004_SDK_EVENT_INGESTION.md) | [开发记录](../development/AGENT_RUNTIME_REQ-004_DEVELOPMENT.md) | — |
| [SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN](../plan/SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN.md)（revoked） | [REQ-006 领取端点 + claim 租约](../requirement/AGENT_RUNTIME_REQ-006_TASK_CLAIM_ENDPOINT.md)（revoked） | — | — |
| | [REQ-007 ConnectorHarness + ConnectorDaemon](../requirement/AGENT_RUNTIME_REQ-007_CONNECTOR_HARNESS_DAEMON.md)（revoked） | — | — |
| | [REQ-008 cli-headless spawn + 进程生命周期](../requirement/AGENT_RUNTIME_REQ-008_CLI_LAUNCH_LIFECYCLE.md)（revoked） | — | — |
| [SEAGULL_CP_M4B_REPLAN_ROCK_PLAN](../plan/SEAGULL_CP_M4B_REPLAN_ROCK_PLAN.md) | [CONNECTOR_REQ-001 Rock 本地闭环（含本地 bot 管理 UI + 多 provider LLM + 本地可观测面板）](../requirement/CONNECTOR_REQ-001_ROCK_LOCAL_LOOP.md)（in-progress：待宿主机手动 boot 验证） | [开发记录](../development/CONNECTOR_REQ-001_DEVELOPMENT.md) | — |
| | [CONNECTOR_REQ-002 认领模型 + ConnectorGateway](../requirement/CONNECTOR_REQ-002_SEAT_CLAIM_GATEWAY.md)（done） | [开发记录](../development/CONNECTOR_REQ-002_DEVELOPMENT.md) | — |
| | [CONNECTOR_REQ-003 事件接口改造 + 端到端联调](../requirement/CONNECTOR_REQ-003_EVENT_PROVENANCE_E2E.md)（done） | [开发记录](../development/CONNECTOR_REQ-003_DEVELOPMENT.md) | — |
| | [CONNECTOR_REQ-004 LLM 中转](../requirement/CONNECTOR_REQ-004_LLM_RELAY.md)（done） | [开发记录](../development/CONNECTOR_REQ-004_DEVELOPMENT.md) | — |
| [CONNECTOR_UI_KEY_AND_CLAIM_PLAN](../plan/CONNECTOR_UI_KEY_AND_CLAIM_PLAN.md) | [CONNECTOR_REQ-005 Web UI：Connector Key + 认领交互](../requirement/CONNECTOR_REQ-005_UI_KEY_AND_CLAIM.md)（in-progress） | [开发记录](../development/CONNECTOR_REQ-005_DEVELOPMENT.md) | — |
| [ROCK_CONSOLE_UI_REFACTOR_PLAN](../plan/ROCK_CONSOLE_UI_REFACTOR_PLAN.md) | [CONNECTOR_REQ-006 Rock 控制台导航壳](../requirement/CONNECTOR_REQ-006_ROCK_CONSOLE_SHELL.md)（done） | [开发记录](../development/CONNECTOR_REQ-006_DEVELOPMENT.md) | — |
| | [CONNECTOR_REQ-007 Rock 控制台面板](../requirement/CONNECTOR_REQ-007_ROCK_CONSOLE_PANELS.md)（done） | — | — |
| | [CONNECTOR_REQ-008 Rock 概览与任务](../requirement/CONNECTOR_REQ-008_ROCK_OVERVIEW_TASK.md)（done） | — | — |
| [ROCK_ONBOARDING_BOT_MGMT_PLAN](../plan/ROCK_ONBOARDING_BOT_MGMT_PLAN.md) | [CONNECTOR_REQ-009 bot 管理统一清单](../requirement/CONNECTOR_REQ-009_BOT_MGMT_UNIFIED.md)（done） | [开发记录](../development/CONNECTOR_REQ-009_DEVELOPMENT.md) | — |
| | [CONNECTOR_REQ-010 专属助理会话 UI](../requirement/CONNECTOR_REQ-010_ASSISTANT_SESSION_UI.md)（done） | — | — |
| | [CONNECTOR_REQ-011 专属助理 preset + 入职 skill](../requirement/CONNECTOR_REQ-011_ASSISTANT_PRESET_SKILL.md)（in-progress：待助手会话→agentBotId 桥接） | [开发记录](../development/CONNECTOR_REQ-011_DEVELOPMENT.md) | — |
| | [CONNECTOR_REQ-012 Seagull 自动分配](../requirement/CONNECTOR_REQ-012_SEAGULL_AUTO_ASSIGN.md)（done） | [开发记录](../development/CONNECTOR_REQ-012_DEVELOPMENT.md) | — |
| | [CONNECTOR_REQ-013 Rock 首次启动添加 key](../requirement/CONNECTOR_REQ-013_ROCK_ONBOARDING_KEY.md)（done） | [开发记录](../development/CONNECTOR_REQ-013_DEVELOPMENT.md) | — |
| [ROCK_TASK_CARD_EXECUTE_PLAN](../plan/ROCK_TASK_CARD_EXECUTE_PLAN.md) | [CONNECTOR_REQ-014 任务卡片化 + 执行流](../requirement/CONNECTOR_REQ-014_TASK_CARD_EXECUTE.md)（done） | [开发记录](../development/CONNECTOR_REQ-014_DEVELOPMENT.md) | — |
| | [CONNECTOR_REQ-015 会话拉起 + 外部工具委派 + 事件回流](../requirement/CONNECTOR_REQ-015_SESSION_LAUNCH_EVENT_FLOW.md)（in-progress） | [开发记录](../development/CONNECTOR_REQ-015_DEVELOPMENT.md) | — |
| [CONNECTOR_LLM_PROXY_RESPONSES_PLAN](../plan/CONNECTOR_LLM_PROXY_RESPONSES_PLAN.md) | [CONNECTOR_REQ-016 Responses 端点基础（纯文本）](../requirement/CONNECTOR_REQ-016_LLM_PROXY_RESPONSES.md)（in-review） | [开发记录](../development/CONNECTOR_REQ-016_DEVELOPMENT.md) | — |
| | [CONNECTOR_REQ-017 Responses 工具往返](../requirement/CONNECTOR_REQ-017_RESPONSES_TOOL_ROUNDTRIP.md)（in-review） | [开发记录](../development/CONNECTOR_REQ-017_DEVELOPMENT.md) | — |
| [TASK_QUEUE_INTERACTION_EVENT_PLAN](../plan/TASK_QUEUE_INTERACTION_EVENT_PLAN.md) | [TASK_QUEUE_REQ-003 rock 本地持久化 + 展示 agent tool 工作记录](../requirement/TASK_QUEUE_REQ-003_ROCK_WORK_RECORD.md)（in-progress） | — | — |
| [TASK_MANAGEMENT_P0_PLAN](../plan/TASK_MANAGEMENT_P0_PLAN.md) | [TASK_QUEUE_REQ-006 rock 执行失败不静默](../requirement/TASK_QUEUE_REQ-006_ROCK_RUN_FAILURE.md)（done） | — | — |

## 1. 功能设计

### 1.1 目标

- 让外部 agent 工具（Pi / OpenCode / Codex / DSH）以 seagull 注册的 agent 身份接入并执行任务。
- 通过本地 **Rock（ConnectorClient）** 承载认领的 agent bot，调度本地工具执行；通过云端 **ConnectorGateway** 接收上报、反向推送任务、下发认领关系。
- 统一 LLM 通路（走云端 LLM Proxy）+ 事件回流（走 M3 事件 schema，经 Rock 转发）。

### 1.2 核心概念

| 概念 | 含义 | 位置 |
|---|---|---|
| **agent bot** | Seagull 注册的虚拟席位（无执行能力） | 云端 |
| **认领（claim）** | 员工排他认领 agent bot（D-033） | 云端 |
| **Rock（ConnectorClient）** | 员工工作台，clone DSH 独立仓库 | 本地 |
| **ConnectorGateway** | 云端网关（接收上报 + 反向推送 + 下发认领） | 云端 |
| **agent 工具** | Codex / Pi / DSH 等真实执行引擎 | 本地 |

### 1.3 数据流

```
任务 → owner=agentBot → 认领员工 → Rock（本地）→ spawn 工具 → 事件回流
                                                        │
                                    LLM 调用 → 云端 LLM Proxy（记忆/额度/路由）
```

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
- 技术：`docs/technical/AGENT_CONNECTOR_PROTOCOL.MD`（接入协议）· `docs/technical/EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD`（任务获取/启动，v6）
- 计划：`docs/plan/SEAGULL_CONTROL_PLANE_PLAN.md`（roadmap）· `docs/plan/SEAGULL_CP_M4B_REPLAN_ROCK_PLAN.md`（Rock 重规划）

## 3. 相关代码文件

- 后端：`app/backend/apps/agents/src/modules/connectors/`（connector-session / llm-proxy / connector-event / connector-registry / internal）
- Rock（独立仓库）：`workspace/rock/`（clone 自 `deepseek-ai/deepseek-harness`）
