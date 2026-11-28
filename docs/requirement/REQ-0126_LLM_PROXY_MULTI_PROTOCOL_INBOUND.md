# Requirement: REQ-0126_LLM_PROXY_MULTI_PROTOCOL_INBOUND

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0126 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN](../plan/LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN.md) |
| 需求管理 ID | — |
| Agent Name | dsh |
| Agent Session | session-aad9c832-d00e-41bd-a94b-8df6a91ef747 |
| 状态 | in-review |
| 创建日期 | 2026-11-23 |
| 最后更新 | 2026-11-26 |

## 2. 需求描述

### 2.1 背景

LLM Proxy 入站当前只有 chat completions（+ responses，REQ-0039/0040）。要支持「默认 anthropic-messages」需新增 anthropic 入站解析，并统一到 8 步流水线。

### 2.2 目标

1. 新增入站端点 `POST /v1/bots/{agentBotId}/messages`（Rock 中转）+ `POST /v1/messages`（agent key 直连，可选）。
2. `anthropic-messages` / `openai-responses` / `chat-completions` 三套入站解析，统一到「鉴权→额度→记忆注入→路由→usage」流水线。
3. 记忆注入按协议适配（anthropic 顶层 `system`、responses `instructions`、chat `system` role）。

### 2.3 验收条件

- [ ] `/v1/bots/{agentBotId}/messages` 可接收 Anthropic Messages 请求并走 8 步流水线。
- [ ] 三套入站解析均能正确提取 messages/tools/usage。
- [ ] 记忆注入在各协议正确落点（system/instructions）。
- [ ] `chat-completions` 入站保持可用（兜底，回归不破）。

## 3. 技术方案摘要

详见 [技术设计](../technical/LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD) §2/§3；协议映射参考 [LLM_WIRE_PROTOCOL_COMPARISON.MD](../technical/LLM_WIRE_PROTOCOL_COMPARISON.MD)。

### 影响范围

- **后端**：`llm-proxy.controller.ts` / `llm-proxy.service.ts`（多协议入站解析）、新 `llm-proxy-anthropic.types.ts`、记忆注入层。
- **API**：新增 `/v1/bots/{agentBotId}/messages`。
- **数据库**：无新集合。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0126_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- Anthropic 入站 `tool_use`/`tool_result` ↔ 内部标准（或透传）的映射是重点，需覆盖工具往返。
- `max_tokens` 在 Anthropic 为必填，入站解析需补默认值或校验。
