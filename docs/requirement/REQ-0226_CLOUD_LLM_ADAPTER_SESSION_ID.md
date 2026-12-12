# Requirement: REQ-0226_CLOUD_LLM_ADAPTER_SESSION_ID

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0226 |
| 所属 Feature | [connector](../feature/CONNECTOR.md) |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296，会话归并 follow-up） |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-12-13 |
| 最后更新 | 2026-12-13 |

## 2. 需求描述

### 2.1 背景

会话归并修复（REQ-0225 follow-up）只覆盖了 `rock-llm-relay`（外部执行器路径②）。`cloud-llm-adapter`（Rock 委派器自身 LLM 调用，路径①）未处理。路径①直接设 `x-rock-session-id`（= `DSH_PARENT_SESSION_ID ?? options.sessionId`），云端 `resolvePassthroughSessionId` 本就优先该 header。

初步排查结论：Rock 委派器的 `options.sessionId` 可正常发给 Seagull，**不需要为 cloud-llm-adapter 增加兜底**。本需求用于把该结论落地成可验证结论（含测试锁定），防止后续回归误判为需要兜底。

### 2.2 目标

确认 `cloud-llm-adapter` 调用侧（路径①）的 session id 透传链路：`options.sessionId` 稳定透传为 `x-rock-session-id` → 云端正确归并，无需兜底。

### 2.3 验收条件

- [ ] 确认 `cloud-llm-adapter` 在 `options.sessionId` 存在时稳定设置 `x-rock-session-id`（并写 `body.sessionId`），云端按该 header 归并。
- [ ] 确认 dsh-remote（`dsh web` Remote API 部署路径）下 `DSH_PARENT_SESSION_ID` 缺失时，委派器自身仍通过 `options.sessionId` 提供会话 id，不落 `bot-${randomUUID()}` 兜底。
- [ ] 补/确认单测：cloud-llm-adapter 在 `options.sessionId` 存在时输出 `x-rock-session-id`；无 sessionId 时行为符合预期（明确记录，而非隐式兜底）。

## 3. 技术方案摘要

排查 + 锁定行为，非新增功能。重点核对 `rock/packages/rock/cloud-llm-adapter/src/adapter.ts` 的 `run()` 中 `x-rock-session-id` 设置逻辑，以及调用侧（agent-loop / rock-tasks 启动 lead bot）是否每次都注入 `options.sessionId`。结论「无需兜底」→ 以单测固化。

### 影响范围

- **后端**：无（除非测试暴露需要补兜底，才动 `cloud-llm-adapter`）。
- **Rock**：`cloud-llm-adapter`（仅排查/补测，不改行为）。
- **前端**：无。
- **数据库**：无。

## 4. 关联文档

- [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296）
- [AGENT_CONNECTOR_PROTOCOL](../../docs/technical/AGENT_CONNECTOR_PROTOCOL.MD)
