# Requirement: REQ-0229_RELAY_USER_TURN_RECONSTRUCTION_FIX

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0229 |
| 所属 Feature | [connector](../feature/CONNECTOR.md) |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296，follow-up） |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-1fee6edc-61ec-4641-bdb6-b6badae392c6 |
| 状态 | done |
| 创建日期 | 2026-12-13 |
| 最后更新 | 2026-12-13 |

## 2. 需求描述

### 2.1 背景

REQ-0228 在 relay 路径用「末位 user 内容」重建 user 轨迹。但实测 wire 协议为 `anthropic-messages`（`llm_logs.wireProtocol`），该协议把三类内容都打包成 `role:user` 消息：

1. 真实用户输入（靠前）
2. `<system-reminder>` / `Time sampled …` runtime-context 快照（靠后）
3. `tool_result` 块（工具循环中追加）

于是 `relayNewUserContent`（取**末位** `role==='user'`）先后取到 runtime-context 快照（turn1）与 tool_result（后续轮），导致：

- turn1 真实输入 `/bot-b0005 你好吗` 丢失——正文变成 `Time sampled while preparing turn 1, step 1…`，真实问题只留在标题（标题取**首条** user：`passthroughUserContent`）。
- 工具结果被误标为 `role=user` 消息并各自 `$inc` turn（`metadata.relayTurn` 从 2 膨胀到 5）。
- `metadata.relayLastUser` 被工具结果污染。

实证（2026-12-13）：DSH `session-8652e016-7304-4460-a5db-e93015e8ae6d`（2 轮真实用户）↔ Seagull `rock-relay-314084d9-a8df-4f93-9908-6cfade9e831f`（5 条 user 消息、`relayTurn=5`、turn3/4/5 为工具结果）。

### 2.2 目标

修正 relay 路径的「新 user 轮」识别：从请求 `messages` 末位向前扫描时跳过 runtime-context 快照与 `tool_result` 块，只把**真实 user 文本**算作新 user 轮；`tool_result` 改落 `agent_parts`（type `tool_result`），不再误标为 user、不再自增 turn。

### 2.3 验收条件

- [ ] turn1 正文 = 真实输入（如 `/bot-b0005 你好吗`），不再是 `Time sampled …`。
- [ ] 工具结果不再以 `role=user` 落库；`metadata.relayTurn` == 真实用户轮数。
- [ ] `tool_result` 在 `agent_parts`（type `tool_result`）可见，挂到对应 assistant 消息。
- [ ] `metadata.relayLastUser` 只记录真实 user 文本。
- [ ] 模型思考（reasoning/thinking）落到 `agent_parts`（type `reasoning`），前端轨迹视图可见。
- [ ] 单测覆盖：anthropic-messages 协议下「真实 user + system-reminder + tool_result」混合请求体 → 只识别真实 user；tool_result 不触发 turn 自增；thinking 块落 reasoning part。

## 3. 技术方案摘要

详见 [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296 §11）与代码。

- **识别修正**：`relayNewUserContent(protocol, body)` 从末位向前扫描时跳过 ① `<system-reminder>` 开头的 runtime-context 快照、② `Time sampled` 行、③ `tool_result` 块，只返回真实 user 文本；`tool_result` 单独返回，供调用方落 part。
- **落库修正**：`rebuildRelayTurn` 只对真实 user `$inc` turn 并写 `role=user`；`recordRelayAssistant` 把 `tool_result` 落 `agent_parts`（type `tool_result`，`output`/`content` + `isError`→`status`/`error`），挂到对应 assistant 消息，不 `$inc` turn。
- **水位修正**：`metadata.relayLastUser` 只记真实 user 文本（跳过快照/工具结果）。
- **硬约束（消息轨迹页不可丢）**：Session 详情「消息轨迹」视图（`SessionDrawer.tsx` + `useSessionState.ts`）是用户可见面，修复**不得删除/清空既有消息、不得移除 relay 路径的消息落库**；本质是「纠正识别逻辑」而非「停写消息」。存量失真会话不回扫（可选另开迁移）。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts`（`relayNewUserContent` / `rebuildRelayTurn` / `recordRelayAssistant` + 必要 helper）、`llm-proxy.service.spec.ts`。
- **前端**：无（消息轨迹页保持现状可用）。
- **数据库**：无 schema 变更（复用 `agent_messages` / `agent_parts` / `agent_sessions.metadata`）。
- **Rock**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0229_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| 2026-12-13 | relay 路径 user 轨迹重建：工具结果/runtime-context 快照被误标为 user、turn 膨胀、真输入丢失 | [fix](../fix/2026-12-13-relay-user-trace-reconstruction.md)（待建） |

## 5. 备注

- **关联 Commit**：`06627de2` docs(requirement): REQ-0229 relay 路径 user 轨迹重建缺陷修复（PLAN-0296 §11）；`db4a10d8` fix(connector): relay 路径 user 轨迹重建修复（REQ-0229）
- **依赖**：REQ-0228（relay 路径重建）、REQ-0227（relay 稳定会话 id）。
- **边界**：仅修正 user / tool_result 识别；step 执行级轨迹与 system 提示词重建仍不在 relay 范围（需执行器侧上报，另开需求）。
