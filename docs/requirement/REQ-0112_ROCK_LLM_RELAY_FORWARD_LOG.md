# Requirement: REQ-0112_ROCK_LLM_RELAY_FORWARD_LOG

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0112 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / LLM Relay / 可观测） |
| 所属 Plan | [ROCK_LLM_RELAY_FORWARD_LOG_PLAN](../plan/ROCK_LLM_RELAY_FORWARD_LOG_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-21 |
| 最后更新 | 2026-11-21 |
| 分支 | Rock 仓库 `rock/connector-client`；文档改动在 Seagull 仓库（本仓库） |

## 2. 需求描述

### 2.1 背景

Rock 工作台里无法看到「会话中用了哪些模型」。`rock-llm-relay`（127.0.0.1:4090，外部工具 Codex/Pi 走 `/v1/bots/{agentBotId}{pathSuffix}`）转发时用 `forceRelayModel` 把请求体顶层 `model` 无条件替换为占位符 `seagull-relay`，当前**不记录任何转发信息**；「Logs」页面（`rock-observability`，nav 文案为 "Logs"）也只展示 session 的 turns/steps/tokens，无模型信息。

### 2.2 目标

1. `rock-llm-relay` 每次转发（含失败/非 200）记录一条日志：原始 `model`、映射后 `model`、`rockSessionId`/`toolSessionId`（能取到就取）、bot、路径、上游状态。
2. 日志持久化到本地 JSONL，按文件大小切分，避免加载占用过多内存。
3. 「Logs」页面能查看最近的 relay 转发记录（模型映射 + bot + 状态）。

### 2.3 验收条件

- [ ] `RelayForwardLog` 含 `timestamp` / `agentBotId` / `pathSuffix` / `rockSessionId?` / `toolSessionId?` / `requestModel?` / `mappedModel` / `boundModel?` / `status?` / `error?`。
- [ ] `relayModelInfo(body)` 一次解析产出「原始 `model`」「body 里的 `sessionId`」「替换后的 body」；`rockSessionId` 从 `x-dsh-session-id` header 优先、body `sessionId` 兜底提取，`toolSessionId` 机会式提取，均取不到则留空。
- [ ] 每次转发（含失败）回调 `onForward` 产出一条日志；`boundModel` 由 `seagull-identity` claim 解析，缺省留空。
- [ ] 日志追加到本地 JSONL，按大小切分（单文件上限约 1MB，滚动 `llm-relay-logs.<seq>.jsonl`，仅保留最近 N 个分片）+ 内存有界环（默认最近 500 条）。
- [ ] `RockLlmRelayService.recentLogs()` 与 `rock-observability.relayLogs()` Remote 可读；Logs 页新增「Relay 转发日志」表（时间 / bot / 路径 / `requestModel → mappedModel`（含 `boundModel`）/ 状态）。
- [ ] 转发主链路零回归：JSONL 追加/内存环失败仅 `warn`，不阻断转发。
- [ ] 文案走 `locales.ts`（中英）；CSS 复用 `--dsw-*` token、复用 `ui-primitives`。

## 3. 技术方案摘要

- **埋点**：`forceRelayModel` → `relayModelInfo`；`forward()` 成功/失败后回调 `RockLlmRelayOptions.onForward`。
- **持久化**：新增 `log-store.ts`（JSONL 按大小切分 + 内存环）；`index.ts` 新增 `logPath` 配置（默认 `../.rock/llm-relay-logs.jsonl`）。
- **映射语义**：`mappedModel` = 占位符 `seagull-relay`；`boundModel` = bot 绑定真实模型（claim 解析），二者都记。
- **可观测桥接**：`rock-llm-relay` 的 `RockLlmRelayService.recentLogs()` → `rock-observability` 新增 `@Remote relayLogs()`（`ctx.get('rockLlmRelay')` 可选依赖）→ Logs 页表格。

### 影响范围

- **Rock 仓库**：`rock-llm-relay`（`types.ts` / `relay.ts` / `index.ts` / 新增 `log-store.ts`）+ `rock-observability`（`index.ts` / `types.ts` / `client/RockObservabilitySection.tsx` / `client/locales.ts` / CSS）。
- **Seagull 后端**：无。
- **数据库**：无（本地 JSONL 文件）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0112_DEVELOPMENT.md) | 未开始 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 两个 session id 均**机会式**记录，取不到留空；让 `rockSessionId` 有值的透传链路（subagent-* 注入父会话 id / adapter 透传 `GenerateOptions.sessionId`）属后续增强，不在本需求范围内。
- 本次只覆盖 `rock-llm-relay`（外部工具 4090 转发）；「调试会话」的模型可观测性在 `cloud-llm-adapter` 另一条链路，后续单独评估。
- `toolSessionId` 的具体来源字段（外部工具 header/body 里的会话标识）开发时与 subagent-* 对齐后确定。
