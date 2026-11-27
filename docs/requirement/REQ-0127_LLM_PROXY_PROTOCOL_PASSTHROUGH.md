# Requirement: REQ-0127_LLM_PROXY_PROTOCOL_PASSTHROUGH

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0127 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN](../plan/LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-23 |
| 最后更新 | 2026-11-23 |

## 2. 需求描述

### 2.1 背景

Proxy 出站当前按 `Provider.type` 选 adapter，内部标准是 OpenAI chat 格式。改为「透传优先」：入站协议与上游协议一致则直通，不一致才翻译。

### 2.2 目标

1. 出站按 `endpoints[P]` 选 baseUrl（P 为入站协议），透传优先。
2. 首版实现 anthropic ↔ responses 一对翻译（覆盖 Codex↔Anthropic 上游）。
3. `P_in == P_out` 直通，零翻译；`P_in != P_out` 走翻译层。

### 2.3 验收条件

- [ ] 入站 responses + 上游 responses endpoint → 直通。
- [ ] 入站 anthropic + 上游 anthropic endpoint → 直通。
- [ ] 入站 responses + 上游 anthropic endpoint → 翻译（responses→anthropic）。
- [ ] 入站 anthropic + 上游 responses endpoint → 翻译（anthropic→responses）。
- [ ] 工具调用/结果在翻译中正确往返（`tool_use`↔`function_call`）。

## 3. 技术方案摘要

详见 [技术设计](../technical/LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD) §3（翻译矩阵 + 映射要点）。

### 影响范围

- **后端**：`proxy/proxy.service.ts`、`proxy/adapters/*`（透传 + 翻译）、`llm-proxy.service.ts`（出站路由）。
- **API**：无新端点。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0127_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0040（上游 tools/tool_calls 支持）先补齐，否则工具往返翻译无上游能力。
- gemini 出站、chat-completions 入站→其他出站翻译留后续。
