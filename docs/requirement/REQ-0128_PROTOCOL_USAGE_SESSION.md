# Requirement: REQ-0128_PROTOCOL_USAGE_SESSION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0128 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN](../plan/LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-11-23 |
| 最后更新 | 2026-12-02 |

## 2. 需求描述

### 2.1 背景

弃用 chat completions 的核心动机是「会话归属 + 单步骤用量收集」能力弱（无状态、无会话 id、usage 仅末 chunk）。改用 responses/anthropic 后，需抽象统一的「会话级 + 单步骤级 usage」模型。

### 2.2 目标

1. 以 responses 的 `response_id`/`previous_response_id` 与 anthropic 的 per-request `usage` 为准，归一为「会话 + 步骤 + usage」三元组。
2. 写 `agent_messages`（替代 chat 无状态 usage）。
3. 会话归属复用 `agent_sessions` + relay 注入的 session id。

### 2.3 验收条件

- [ ] responses 单步骤 `usage` 正确回收（含 `response_id` 关联）。
- [ ] anthropic per-request `usage`（含 cache tokens）正确回收。
- [ ] 会话级 usage 聚合正确（多步骤归一会话）。
- [ ] chat-completions 兜底路径 usage 回收不破（兼容）。

## 3. 技术方案摘要

详见 [技术设计](../technical/LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD) §4。

### 影响范围

- **后端**：`llm-proxy.service.ts` usage 回收、`agent_messages` 写入、会话归属。
- **数据库**：`agent_messages` / `agent_sessions`。
- **API**：无新端点。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0128_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 关联 REQ-0111（LLM Proxy 会话持久化到 agent_sessions），会话归属依赖其落地。
- Anthropic 无服务端会话，会话归属靠 Proxy 侧 session 标识。
- **已落地（2026-12-02，随 REQ-0127 全协议直通）**：直通路径从原始响应按协议回收 usage（chat `usage`、responses `usage`、anthropic `cache_*`），并恢复 session 确保 + user/assistant 消息落库 + cost + llm_log（`beginPassthroughTurn` / `recordPassthroughResult` / `usageFromRawText` / `assistantTextFromRaw` / `passthroughUserContent`）。流式通过缓冲原始 SSE 文本后解析 usage。
- **暂缓项**：responses 的 `response_id`/`previous_response_id` 关联未落库（本需求「含 response_id 关联」验收项），后续补 `agent_messages.metadata.responseId`。
