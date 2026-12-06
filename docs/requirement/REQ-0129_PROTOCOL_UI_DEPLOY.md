# Requirement: REQ-0129_PROTOCOL_UI_DEPLOY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0129 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN](../plan/LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-11-24 |
| 最后更新 | 2026-12-02 |

## 2. 需求描述

### 2.1 背景

LLM wire 协议下放（REQ-0124~0128）已打通「协议透传」的后端主链路，但前端与部署落地仍是缺口：

- 渠道（Provider）管理页仍只有「单协议类型 + 单 baseUrl」，无法配置多协议 `endpoints`。
- bot 详情页不展示「模型绑定的渠道支持哪些协议」。
- 部署 bot 时无法按渠道支持的协议选择协议。
- Rock「LLM 代理」抽屉的协议是只读，无法筛选切换。
- 部署 skill 仍硬编码协议（`wire_api="chat"` 等），未消费 `checklist.wireProtocol`。

### 2.2 目标

1. Seagull 渠道管理支持多协议 `endpoints` 编辑（勾选协议 + 各协议 baseUrl）。
2. Seagull / Rock 的 bot 详情页模型部分展示渠道支持的协议列表。
3. Rock 部署弹窗按「模型绑定的渠道支持的协议」过滤并提供选择。
4. Rock「LLM 代理」抽屉协议可筛选（切换后重拉 checklist）。
5. 三个部署 skill（codex/dsh/opencode）按 `checklist.wireProtocol` 写 `wire_api` / `api` / `npm`。

### 2.3 验收条件

- [ ] 渠道管理「创建/编辑」可勾选多协议并为每个协议填 baseUrl，提交写入 `Provider.endpoints`。
- [ ] Seagull agent 详情页 + Rock bot 详情页「模型」部分展示渠道支持的协议。
- [ ] Rock 部署确认弹窗协议选项 = 渠道支持的协议（回退全量），默认预选按工具能力 + 渠道支持回退。
- [ ] Rock「LLM 代理」抽屉协议 radio 可切换，切换后 checklist（baseUrl/protocol）更新。
- [ ] 部署 skill 不再硬编码协议，按 `checklist.wireProtocol` 映射写配置。

## 3. 技术方案摘要

详见 [技术设计](../technical/LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD)（数据模型 + 协议映射）。

- **协议列表数据流**：`Provider.endpoints`（keys）→ `seat_claim.model.supportedProtocols` → Rock `BotLlm`/`LlmProxyChecklist.supportedProtocols` → 前端展示/筛选。
- **协议 → 工具配置映射**：codex `wire_api`（responses/chat）、dsh `api`（openai-completions/openai-responses/anthropic-messages）、opencode `npm`（@ai-sdk/openai-compatible/@ai-sdk/openai/@ai-sdk/anthropic）。

### 影响范围

- **后端（Seagull）**：`seat-claim.service.ts`（`BotModelInfo.supportedProtocols` + 批量查 `Provider.endpoints`）。
- **前端（Seagull）**：`Providers.tsx`（EndpointsEditor）、`BasicInfoTab.tsx`/`useAgentDetail.ts`/`AgentDetail.tsx`（协议展示）、`types/index.ts`、`providerService.ts`。
- **Rock**：`rock-bot-manager`（types/unify/proxy/index + BotDetailDrawer/LlmProxyFields/RockBotManagerSection/locales）。
- **文档**：`docs/skill/rock-config-codex/dsh/opencode.md`（协议映射）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0129_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- opencode 无独立 `api` 字段，协议由 `npm`（AI SDK provider 包）隐式决定；且 provider 级 `npm` 需同 provider 下配 `models` 才生效。
- relay 的 anthropic pathSuffix 为 `/messages`，与 Anthropic 官方 `/v1/messages` 差 `/v1` 前缀，外部 Anthropic 工具（Pi/Claude Code）接 relay 时需兼容（后续）。
