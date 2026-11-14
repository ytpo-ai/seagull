# Requirement: CONNECTOR_REQ-001_ROCK_LOCAL_LOOP

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-001 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorGateway / 认领模型） |
| 所属 Plan | [SEAGULL_CP_M4B_REPLAN_ROCK_PLAN](../plan/SEAGULL_CP_M4B_REPLAN_ROCK_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | in-progress（3 插件 + 委派器化 done；P0 spawn Codex + 事件回流已验证，Web GUI 可见待全量 build；**本地闭环扩展 Host 侧 done：多 provider LLM + bot 管理服务 + 可观测 fold；Client UI 页待做**） |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

M4 B 轨旧实现（云端 `ConnectorDaemon` spawn）因「云-端分离拓扑」方向错误已回退。新方向 v6：**Rock（礁石）** = ConnectorClient，是跑在员工个人电脑上的**本地员工工作台**，基于 DSH（`deepseek-ai/deepseek-harness`）独立仓库改造。事件链从「外部工具 → Seagull」变为「外部 agent 工具 → Rock → Seagull」。

本需求落地 Phase 1 的**本地闭环**：clone DSH → 验证 `subagent-codex` spawn Codex + 事件回流，再叠加 3 插件 + agent-loop 委派器化。**不依赖 Seagull 云端改造**，可独立验收。

### 2.2 目标

1. **Rock 独立仓库**：clone DSH → `/Users/van/Workspace/seagull/workspace/rock`（独立 git 仓库，礁石）。
2. **P0 最小验证**：复用 DSH 现成 `subagent-codex` + `tool-subagent`，验证「委派 → spawn Codex → 完成通知/事件回流 → 本地 session log / Web GUI 可见」链路成立（验证「基于 DSH 改造」路线）。
3. **插件① cloud-llm-adapter**：实现 `@deepseek-ai/dsh-llm` 的 adapter，将 Rock 内 `ctx.llm` 的模型调用 base_url 路由到云端 LLM Proxy（`/v1/chat/completions`）。
4. **插件② seagull-identity**：同步云端认领关系（`SeatClaim`）为 agent-loop 的 `agents: []` 多条目（每个认领 bot 一个条目），并绑定 subagent provider（codex/acp/dsh-sdk）；支持本地 standalone 自定义 bot。
5. **插件③ gateway-reporter**：订阅 session 事件，出站批量上报云端 ConnectorGateway；本地 SQLite/缓冲 + 离线补传。
6. **agent-loop 委派器化**：保留 agent-loop 作调度骨架，唯一工具为 `tool-subagent`（委派 Codex/Pi/DSH），不自己 call model 思考。
7. **本地 bot 管理（新增）**：Rock UI 可增删改查自定义 agent bot；bot 来源 = 云端认领（SeatClaim）∪ 本地自定义，每个 bot 独立配置上游 LLM 与工具绑定，本地即可形成「agent bot → 执行」闭环。
8. **多 provider LLM（新增）**：`cloud-llm-adapter` 泛化为「通用 OpenAI-compatible 多 provider adapter」，自定义 bot 的上游 LLM 可为**任意官方 API + apiKey**（DeepSeek/OpenAI/通义等），不必依赖 Seagull；`seagull-cloud` 降为其中一个 provider。
9. **本地可观测面板（新增）**：Rock 本地持久化 agent 工具上报的 events（复用 DSH `session-persistence` SQLite），UI 简单展示「哪个 bot 执行了哪个 session、多少轮/步、用了多少 token」。

### 2.3 验收条件

- [ ] `workspace/rock` 为独立 git 仓库，clone 自 `deepseek-ai/deepseek-harness`。
- [ ] P0：`subagent-codex` 委派可 spawn Codex 进程，完成通知/事件回落到本地 session log，Web GUI 可见。
- [ ] 插件①：`ctx.llm` 经 `seagull-cloud` provider 路由到云端 base_url（可配置 `baseUrl` + `agentApiKey`）。
- [x] 插件①（扩展）：adapter 支持多 provider 注册，每个 provider 独立 `baseUrl` + `apiKey` + 模型列表，官方 OpenAI-compatible 端点可直连（`seagull-cloud` 为其中之一）。
- [ ] 插件②：从云端认领关系生成 agent-loop `agents: []` 条目，每个 bot 绑定一个 subagent provider；standalone 分支可本地自定义 bot。
- [ ] 插件③：session 事件可出站批量上报；断网时本地缓冲、恢复后补传（幂等 eventId）。
- [ ] 委派器化：parent agent 唯一工具为 `tool-subagent`，委托给绑定工具，不直接 call model。
- [ ] Bot 管理 UI：Rock UI 可新增/编辑/删除自定义 bot，`BotDefinition`（id/name/llm/tool）持久化，per-bot `provider/model` 热生效到 agent-loop `agents`。（**Host 侧 done**：`ctx.rockBots` CRUD + JSON 持久化；Client UI 页待做）
- [ ] 本地可观测面板：Rock UI 按 bot 聚合展示 session 列表及「轮数/步数/token」；events 落本地 SQLite，不依赖 Seagull。（**Host 侧 done**：`ctx.rockObservability.rows()` fold；Client UI 页待做）
- [x] 相关 DSH 单元测试通过；`CONNECTOR` 追溯表登记。（Rock `packages/rock` 25/25）

## 3. 技术方案摘要

详见 [EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD](../technical/EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD) v6 §4「基于 DSH 改造」：

- **复用 DSH 现成包**：`subagent-codex` / `subagent-acp` / `subagent-dsh-sdk` / `tool-subagent` / `core/agent-loop` / `core/session` / `preset`（`agents: []`）；**本地闭环扩展复用** `session-persistence`（SQLite 事件落库）+ `session-query`（检索）+ `session-stats`（turns/steps/decodeTokens projection）+ `credentials`（apiKey）。
- **3 个新插件**（Rock 内新增 package）：
  - `cloud-llm-adapter` → 实现 `dsh-llm` adapter contract（`registerAdapter` + `stream` + `listModels`），**泛化为多 provider OpenAI-compatible**：每个 provider 独立 `baseUrl + apiKey + 模型列表`，`seagull-cloud` 为其中之一。
  - `seagull-identity` → 拉取 `SeatClaim` → 注入 agent-loop `Config.agents`；绑定工具 → `tool-subagent` provider；**bot 来源扩展为云端认领 ∪ 本地自定义**，`renderAgents()` 输出 per-bot `provider/model`。
  - `gateway-reporter` → 订阅 session 事件 → 批量 POST 云端 gateway（本地缓冲 + 离线补传，eventId 幂等）。
- **本地自包含新增**：
  - `BotDefinition` 存储（SQLite/JSON）：`{ id, name, llm { provider, baseUrl, apiKey, model }, tool { toolType } }`，由 bot 管理 UI 读写。
  - Bot 管理 UI（Client slot）：列表/新建/编辑/删除，热生效到 agent-loop `agents`。
  - 可观测面板（Client slot）：复用 `session-query` + `session-stats` `wire.view`，按 bot 聚合「session / 轮数 / 步数 / token」。
- **委派器化**：Rock preset 中每个 agent 条目仅挂 `tool-subagent`（provider=绑定工具），persona 声明「thin relay：只委派、不思考」。
- **契约冻结**：出站事件复用 M3 四类事件 schema（含溯源字段预留），先冻结再开发。

### 影响范围

- **Rock（独立仓库 `workspace/rock`）**：新增 3 个 plugin package + Rock preset（web profile）+ agent-loop 委派器化配置；**新增/扩展**：bot 管理 UI + 可观测面板（Client slot）+ 多 provider LLM adapter 泛化 + 本地 `BotDefinition` 存储。
- **后端（seagull）**：本需求**不修改** seagull backend（Phase 2/3 才做）。
- **数据库**：无云端改动（云端 `seat_claims` 属 REQ-002）；Rock 本地复用 DSH `storage-sqlite`（session/events 持久化）+ 本地 `BotDefinition` 存储。
- **API**：Rock 内 `ctx.llm` 走多 provider（官方 OpenAI-compatible base_url + key，或 `seagull-cloud` 指向云端）；出站上报目标 gateway 端点（Phase 2 落地）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-001_DEVELOPMENT.md) | 已落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **约束**：Rock 独立仓库开发，seagull 仓库仅承载 Phase 2/3；先冻结「出站协议 + 事件 schema（含溯源字段）」再联调。
- **风险**：`subagent-codex` 事件粒度是否够云端评价/记忆用（P0 优先验证）；委派器化「不 call model」在 DSH agent-loop 架构下需以「thin relay persona + 唯一 tool-subagent」落地。
- **本地闭环扩展风险**：官方 LLM apiKey 泄露面（走 `credentials` 服务不落明文）；token 口径（`session-stats` 现成仅折输出 token `decodeTokens`，input+output 总量需扩展 projection）；Bot 管理 / 可观测 UI 的 slot 选型（参考 DSH Plugin Manager 管理类列表页）。
- **依赖**：DSH（`subagent-codex` / `tool-subagent` / `dsh-llm` / `agent-loop` / `preset` / `session-persistence` / `session-query` / `session-stats` / `credentials`）；seagull 侧无依赖。
