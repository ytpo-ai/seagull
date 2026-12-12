# Requirement: REQ-0226_CLOUD_LLM_ADAPTER_SESSION_ID

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0226 |
| 所属 Feature | [connector](../feature/CONNECTOR.md) |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296，会话归并 follow-up） |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-32045a15-8c79-408c-95dc-2651339d6492 |
| 状态 | done |
| 创建日期 | 2026-12-13 |
| 最后更新 | 2026-12-13 |

## 2. 需求描述

### 2.1 背景

会话归并修复（REQ-0225 follow-up）只覆盖了 `rock-llm-relay`（外部执行器路径②）。`cloud-llm-adapter`（Rock 委派器自身 LLM 调用，路径①）未处理。路径①直接设 `x-rock-session-id`（= `DSH_PARENT_SESSION_ID ?? options.sessionId`），云端 `resolvePassthroughSessionId` 本就优先该 header。

初步排查结论：Rock 委派器的 `options.sessionId` 可正常发给 Seagull，**不需要为 cloud-llm-adapter 增加兜底**。本需求用于把该结论落地成可验证结论（含测试锁定），防止后续回归误判为需要兜底。

### 2.2 目标

确认 `cloud-llm-adapter` 调用侧（路径①）的 session id 透传链路：`options.sessionId` 稳定透传为 `x-rock-session-id` → 云端正确归并，无需兜底。

### 2.3 验收条件

- [x] 确认 `cloud-llm-adapter` 在 `options.sessionId` 存在时稳定设置 `x-rock-session-id`（并写 `body.sessionId`），云端按该 header 归并。
- [x] 确认 dsh-remote（`dsh web` Remote API 部署路径）下 `DSH_PARENT_SESSION_ID` 缺失时，委派器自身仍通过 `options.sessionId` 提供会话 id，不落 `bot-${randomUUID()}` 兜底。
- [x] 补/确认单测：cloud-llm-adapter 在 `options.sessionId` 存在时输出 `x-rock-session-id`；无 sessionId 时行为符合预期（明确记录，而非隐式兜底）。

## 3. 技术方案摘要

排查 + 锁定行为，非新增功能。重点核对 `rock/packages/rock/cloud-llm-adapter/src/adapter.ts` 的 `run()` 中 `x-rock-session-id` 设置逻辑，以及调用侧（agent-loop / rock-tasks 启动 lead bot）是否每次都注入 `options.sessionId`。结论「无需兜底」→ 以单测固化。

### 影响范围

- **后端**：无（除非测试暴露需要补兜底，才动 `cloud-llm-adapter`）。
- **Rock**：`cloud-llm-adapter`（仅排查/补测，不改行为）。
- **前端**：无。
- **数据库**：无。

### 排查结论（2026-12-13 确认：cloud-llm-adapter 无需兜底）

调用链与依据：

1. **调用侧稳定注入 sessionId**：`rock-tasks/src/index.ts` `launchSession()` 以固定 `sessionId = ${botId}-${randomUUID()}`（一次生成、会话内稳定复用）创建 lead bot；`agent-loop/src/agent.ts:746` 每次 LLM 请求固定写 `sessionId: this.session.id`，即该稳定会话 id。
2. **adapter 优先 header、无 random 兜底**：`cloud-llm-adapter/src/adapter.ts:527-531` 在 relay 路由下 `x-rock-session-id = process.env.DSH_PARENT_SESSION_ID ?? options.sessionId`；`buildBody` 三种 wire 协议均写 `body.sessionId`。adapter 自身没有任何 `randomUUID` 兜底。
3. **`DSH_PARENT_SESSION_ID` 仅存在于子进程**：该 env 只在 spawn 子进程 subagent（`subagent-codex/src/index.ts:184`、`subagent-dsh-sdk/src/index.ts:160`）时注入到子进程 env，lead bot 自身进程（含 `dsh web` Remote API 部署路径）不设置它 → 委派器自身 LLM 调用始终以 `options.sessionId` 提供会话 id。
4. **云端按 header 归并**：`llm-proxy.service.ts` `resolvePassthroughSessionId` 优先级 `x-rock-session-id → x-session-id → body.sessionId → bot-${randomUUID()}`；因第 1/2 步保证 `x-rock-session-id` 恒有稳定值，`bot-${randomUUID()}` 兜底不会在路径①被触发。

结论：`cloud-llm-adapter` 调用侧（路径①）的 `options.sessionId` 稳定透传为 `x-rock-session-id`，无需为其增加兜底。

### 单测锁定

`rock/packages/rock/cloud-llm-adapter/tests/cloud-llm-adapter.spec.ts` 新增 3 例：

- `options.sessionId` 存在且 `DSH_PARENT_SESSION_ID` 缺失 → `x-rock-session-id` = sessionId（并写 `body.sessionId`）。
- `DSH_PARENT_SESSION_ID` 存在 → 优先 env 值。
- 两者皆无 → 省略 `x-rock-session-id`（不隐式兜底）。

`pnpm exec vitest run packages/rock/cloud-llm-adapter`：2 files / 29 tests passed。

## 4. 关联文档

- [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296）
- [AGENT_CONNECTOR_PROTOCOL](../../docs/technical/AGENT_CONNECTOR_PROTOCOL.MD)
