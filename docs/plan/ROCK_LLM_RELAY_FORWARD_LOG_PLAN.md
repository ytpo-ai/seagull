# Plan: ROCK_LLM_RELAY_FORWARD_LOG_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / LLM Relay） |
| 需求管理 ID | —（本次暂不拆分 requirement） |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | draft |
| 优先级 | high |
| 创建日期 | 2026-11-21 |

## 2. 背景

Rock 工作台里无法看到「会话中用了哪些模型」。其中一条可观测缺口在 [`rock-llm-relay`](../../workspace/rock/packages/rock/rock-llm-relay/src/relay.ts)：它是 127.0.0.1:4090 的 loopback 转发（外部工具 Codex/Pi 走 `/v1/bots/{agentBotId}{pathSuffix}`），[`forceRelayModel`](../../workspace/rock/packages/rock/rock-llm-relay/src/relay.ts) 会把请求体里的顶层 `model` 无条件替换为占位符 `seagull-relay` 后转发到云端 Proxy。

当前该插件**不记录任何转发信息**，导致「原始请求 model」与「映射后的 model」都不可见。而「Logs」页面（[`rock-observability`](../../workspace/rock/packages/rock/rock-observability/src/client/RockObservabilitySection.tsx)，nav 文案为 "Logs"）目前只展示 session 的 turns/steps/outputTokens，同样没有模型信息。

## 3. 目标

1. `rock-llm-relay` 每次转发（含失败/非 200）记录一条日志，至少包含：时间、`agentBotId`、`rockSessionId`/`toolSessionId`（入站能取到就取、取不到留空）、路径、**原始请求 model 参数**、**映射后的 model id**、上游状态。
2. 日志持久化到本地（JSONL 文件），重启不丢。
3. 「Logs」页面能查看最近的 relay 转发记录（模型映射 + bot + 状态）。

## 4. 执行步骤

1. [ ] `rock-llm-relay/src/types.ts`：新增 `RelayForwardLog`（`timestamp` / `agentBotId` / `pathSuffix` / `rockSessionId?` / `toolSessionId?` / `requestModel?` / `mappedModel` / `boundModel?` / `status?` / `error?`）。
2. [ ] `rock-llm-relay/src/relay.ts`：`forceRelayModel` 重构为 `relayModelInfo(body)`（一次解析同时产出「原始 `model`」「body 里的 `sessionId`」与「替换后的 body」）；`handle()`/`forward()` 从入站 header/body **机会式**提取 `rockSessionId`（`x-dsh-session-id` header 优先、body `sessionId` 兜底）与 `toolSessionId`（外部工具自带的会话标识，能取到就取）；`forward()` 在成功/失败后回调新增的 `RockLlmRelayOptions.onForward?`。
3. [ ] `rock-llm-relay/src/index.ts` + 新增 `log-store.ts`：新增 `logPath` 配置（默认 `../.rock/llm-relay-logs.jsonl`）；按**文件大小切分**（单文件上限如 1MB，超出滚动到 `llm-relay-logs.<seq>.jsonl`，仅保留最近 N 个分片，避免加载占用过多内存）；每条日志追加一行 JSON + 内存有界环（默认最近 500 条）；`onForward` 里先用 `seagull-identity` claim 解析 `boundModel`（`IdentityLike` 扩到含 `model`），再落盘。
4. [ ] `rock-llm-relay` 的 `RockLlmRelayService` 新增 `recentLogs(): RelayForwardLog[]`（最新在前）。
5. [ ] `rock-observability`：控制器新增 `@Remote relayLogs()`（读 `ctx.get('rockLlmRelay')?.recentLogs() ?? []`，可选依赖）；`RockObservabilitySection` 在 session 表下方新增「Relay 转发日志」表（时间 / bot / 路径 / `requestModel → mappedModel`（含 `boundModel` 时附真实模型）/ 状态）；`locales.ts` 中英 key；CSS 复用 `--dsw-*` token。
6. [ ] 单测：`relayModelInfo` 的原始/映射 model 提取、`log-store` 的 JSONL 追加 + 环容量；`tsc -b`（host + client）+ 相关 lint 通过。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0112 | rock-llm-relay 转发日志（模型映射 + 双 session id，本地落盘 + Logs 页展示） | [REQ-0112_ROCK_LLM_RELAY_FORWARD_LOG](../requirement/REQ-0112_ROCK_LLM_RELAY_FORWARD_LOG.md) | draft |

## 6. 关键影响点

- **Rock 仓库**：`rock-llm-relay`（`types.ts` / `relay.ts` / `index.ts` / 新增 `log-store.ts`）+ `rock-observability`（`index.ts` / `types.ts` / `client/RockObservabilitySection.tsx` / `client/locales.ts` / CSS）。
- **Seagull 后端**：无。
- **数据库**：无（本地 JSONL 文件，非 DB）。

## 7. 风险与依赖

- **日志不阻断转发**：JSONL 追加/内存环失败仅 `warn`，转发主链路零回归。
- **两个 session id 机会式记录**：`rockSessionId`（Rock/DSH delegator 会话 id，取自 `x-dsh-session-id` header 或 body `sessionId`）与 `toolSessionId`（外部工具自带会话标识）都记录，能取到就取、取不到留空。让 `rockSessionId` 有值的透传链路（subagent-* 注入父会话 id / adapter 透传 `GenerateOptions.sessionId`）属后续增强，不阻塞本日志功能。
- **JSONL 增长**：按大小切分 + 仅保留最近 N 个分片（见执行步骤 3）；UI 只读内存环，不整文件加载。
- **链路范围**：本次只覆盖 `rock-llm-relay`（外部工具 4090 转发）；「调试会话」的模型可观测性在 `cloud-llm-adapter`（直连云端）另一条链路，后续单独评估。

## 8. 备注

- 映射语义（已定）：`mappedModel` = relay 实际打上的占位符 `seagull-relay`（`forceRelayModel` 的产物）；`boundModel` = bot 绑定真实模型（claim 解析，即「实际用的模型」，用户真正关心的一列）。二者都记录，Logs 页三列（原始 / 映射 / 绑定）可见。
- 分支：Rock 仓库 `rock/connector-client`；文档改动在 Seagull 仓库（本仓库）。
- UI 规范：`workspace/rock/docs/rules/UI.md`（复用 `ui-primitives` + `--dsw-*` token，文案 i18n）。
