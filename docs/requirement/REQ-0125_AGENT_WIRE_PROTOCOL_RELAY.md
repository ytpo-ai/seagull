# Requirement: REQ-0125_AGENT_WIRE_PROTOCOL_RELAY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0125 |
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

协议要下放到 agent bot（Rock 端），`rock-llm-relay` 当前固定按 `/v1/bots/{agentBotId}/chat/completions` 转发。需让 bot 声明 `wireProtocol`，relay 按协议穿透（不做翻译），并在 agent 展示支持的协议。

### 2.2 目标

1. Rock 本地 bot 定义新增 `wireProtocol`（默认 `anthropic-messages`）。
2. `rock-llm-relay` 按 pathSuffix 识别协议（`/messages`/`/responses`/`/chat/completions`）并透传到 Proxy 对应端点，**不做翻译**。
3. 部署时按 bot 协议写外部工具 `wire_api`（Codex→responses，Pi/Claude Code→anthropic）。
4. agent（bot 卡片 / 详情）显示支持的协议。

### 2.3 验收条件

- [ ] `rock-bot-manager` bot 定义含 `wireProtocol`，绑定工具时按能力推荐（Codex→responses，其余→anthropic）。
- [ ] `rock-llm-relay` 按 pathSuffix 映射协议并透传，注入溯源 header 不变。
- [ ] 部署流程按 bot 协议写工具 provider 配置（`wire_api` / base_url path）。
- [ ] bot 卡片/详情展示 agent 支持协议列表。

## 3. 技术方案摘要

详见 [技术设计](../technical/LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD) §1.3/§2。

### 影响范围

- **后端（Rock 独立仓库）**：`rock-bot-manager`（bot 定义 + 部署 + 协议显示）、`rock-llm-relay`（pathSuffix→协议透传）、`cloud-llm-adapter`（按协议转发）。
- **前端（Rock）**：bot 管理页协议选择/显示。
- **数据库**：Rock 本地 bot 配置（JSON 文件/持久化）。
- **API**：无云端 API 变更（协议不存云端）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0145_DEVELOPMENT.md) | 已完成（relay pathSuffix 透传 + 协议选择实现在 REQ-0145 批次） |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- relay 不翻译，协议透传由 Proxy 端处理。
- 协议识别以 pathSuffix 为准，`x-seagull-wire-protocol` header 仅冗余/校验。
- **已落地（2026-12-02 核对）**：relay 按 pathSuffix 透传已实现（`rock-llm-relay/src/relay.ts`，`/messages`→anthropic-messages、`/responses`→openai-responses、`/chat/completions`→chat-completions，仅盖溯源 header + 转发、零翻译）；协议**选择**落地在 REQ-0145（`cloud-llm-adapter` `preferredWireProtocol()` 运行时按渠道 `supportedProtocols` 选协议，**替代**了本需求原「bot 显式 `wireProtocol` 字段」设计）；协议**显示**见 REQ-0143。开发记录待补。
