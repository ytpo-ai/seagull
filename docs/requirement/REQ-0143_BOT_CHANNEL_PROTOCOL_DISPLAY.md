# Requirement: REQ-0143_BOT_CHANNEL_PROTOCOL_DISPLAY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0143 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [BOT_CHANNEL_PROTOCOL_DISPLAY_PLAN](../plan/BOT_CHANNEL_PROTOCOL_DISPLAY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-fedd2126-2e24-427d-82ff-109c1cc6a6fe |
| 状态 | done |
| 创建日期 | 2026-11-26 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

渠道（Provider）已支持多协议 `endpoints`（REQ-0124/0129）。Bot 绑定的渠道所支持的 wire 协议（`chat-completions` / `openai-responses` / `anthropic-messages`）应能从渠道 `endpoints` 派生，并在三处展示：

1. Seagull Bot 管理详情页（`/agents/:id` 基础信息 → 模型卡片）。
2. Rock Bot 详情抽屉（BotDetailDrawer 模型卡片）。
3. Rock Bot「LLM 代理」抽屉（LlmProxyFields 协议项）。

例：`coder-van` 绑 `deepseek` 渠道，deepseek `endpoints` 含三协议 → 三处展示「支持所有协议」。

### 2.2 目标

- 后端 `seat-claim` 的 `BotModelInfo` 增加 `supportedProtocols`（WireProtocol 列表），随认领/助理接口下发到 Rock。
- Rock 把 `supportedProtocols` 透传到 Bot 详情页与 LLM 代理抽屉并展示。
- Seagull agent 详情页接线展示渠道支持协议。

### 2.3 验收条件

- [ ] `BotModelInfo.supportedProtocols` 从渠道 `endpoints`（缺失时 `type`+`baseUrl` 派生）解析，随 `/claims`（含助理）下发。
- [ ] Seagull agent 详情页「基础信息 → 模型 → 支持的协议」展示绑定渠道支持的协议列表。
- [ ] Rock Bot 详情抽屉模型卡片展示绑定渠道支持的协议列表（云端 bot）。
- [ ] Rock「LLM 代理」抽屉展示该 bot 绑定渠道支持的不同协议列表。
- [ ] 老渠道无 `endpoints` 时不报错，按 `type` 派生兜底；Gemini 展示为空。

## 3. 技术方案摘要

详见 [技术设计](../technical/LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD) §1.2（渠道多协议 endpoints）。

- **数据流**：`Provider.endpoints`（keys）→ `seat-claim.BotModelInfo.supportedProtocols` → Rock `BotRow` / `LlmProxyChecklist.supportedProtocols` → 前端展示。
- **标签映射**：Seagull 已有 `PROTOCOL_LABELS`；Rock 前端新增 `WireProtocol → 展示标签`（与 Seagull 对齐）。

### 影响范围

- **后端（Seagull）**：`seat-claim.service.ts`（`BotModelInfo.supportedProtocols` + 渠道 `endpoints` 批量解析）。
- **前端（Seagull）**：`useAgentDetail.ts`（计算 `channelProtocols`）、`AgentDetail.tsx`（传参）。
- **Rock**：`rock-bot-manager`（types/unify/proxy/index/client/locales）。
- **数据库**：无。
- **API**：无契约变更（字段纯新增透传）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0143_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- Rock 为独立 git 仓库，需与 Seagull 主仓库分开提交。
- 本轮仅展示协议列表，不做协议切换（radio + checklist 联动留作后续）。
