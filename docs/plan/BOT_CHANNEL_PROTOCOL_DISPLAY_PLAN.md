# Plan: BOT_CHANNEL_PROTOCOL_DISPLAY_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | BOT_CHANNEL_PROTOCOL_DISPLAY_PLAN（文件名即标识） |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Session | session-fedd2126-2e24-427d-82ff-109c1cc6a6fe |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-11-26 |

## 2. 背景

REQ-0124 / REQ-0129 已把渠道（Provider）从「单 `type` + 单 `baseUrl`」演进为「多协议 `endpoints: Record<WireProtocol, { baseUrl }>`」，并在渠道管理页（`Providers.tsx`）展示了「支持协议」列。但协议列表还没有下放到「Bot 绑定的渠道」展示层：

- Bot 绑定的渠道支持的 wire 协议（`chat-completions` / `openai-responses` / `anthropic-messages`）应能从渠道 `endpoints` 派生，并在三处展示：Seagull Bot 管理详情、Rock Bot 详情页、Rock Bot「LLM 代理」抽屉。
- 例：`coder-van` 绑 `deepseek` 渠道，deepseek `endpoints` 含全部三协议 → 三处都展示「支持所有协议」。

## 3. 目标

1. 后端 `seat-claim` 的 `BotModelInfo` 增加 `supportedProtocols`，随认领/助理下发到 Rock。
2. Rock `BotRow` / `LlmProxyChecklist` 透传并展示协议列表。
3. Seagull agent 详情页「基础信息」接线展示渠道支持协议（`BasicInfoTab` 已有渲染逻辑，仅缺数据源）。

## 4. 执行步骤

1. [ ] 后端：`seat-claim.service.ts` 注入 `Provider` model；`BotModelInfo` 增 `supportedProtocols?: WireProtocol[]`；`toModelInfo`/`enrichList` 按 `model.providerId`（回退 `model.provider` 名）批量查渠道，用 `resolveProviderEndpoints` 取 `Object.keys(endpoints)` 作为支持协议。
2. [ ] Rock 类型与透传：`types.ts` 给 `BotModelInfo`/`BotRow`/`LlmProxyChecklist` 增 `supportedProtocols?`；`unify.ts` 透传到 `BotRow`；`index.ts` `getLlmProxy` 传入；`proxy.ts` 写入 checklist。
3. [ ] Rock Bot 详情页：`BotDetailDrawer.tsx` 模型卡片展示协议列表（云端 bot 用 `bot.supportedProtocols`，本地 bot 维持 `llm.protocol`）；`locales.ts` 补 key + WireProtocol→标签映射。
4. [ ] Rock LLM 代理抽屉：`LlmProxyFields.tsx` 渲染 `checklist.supportedProtocols`（仅展示，不做切换）。
5. [ ] Seagull 前端：`useAgentDetail.ts` 由 `provider.endpoints` 计算 `channelProtocols`（含老渠道回退）；`AgentDetail.tsx` 传入 `BasicInfoTab`。
6. [ ] 测试与文档：更新/新增 seat-claim 单测、Rock `proxy.spec.ts`/`bot-detail-drawer.client.spec.tsx`/`llm-proxy-fields.client.spec.tsx`；更新 feature 追溯表；Seagull 与 Rock 分别提交。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0143 | Bot 绑定渠道支持协议展示（Seagull 详情 + Rock 详情 + Rock LLM 代理） | [链接](../requirement/REQ-0143_BOT_CHANNEL_PROTOCOL_DISPLAY.md) | draft |

## 6. 关键影响点

- **后端**：`apps/agents/src/modules/connectors/seat-claim/seat-claim.service.ts`（`BotModelInfo` + 渠道解析）。
- **前端（Seagull）**：`components/agent-detail/hooks/useAgentDetail.ts`、`pages/AgentDetail.tsx`。
- **Rock**：`packages/rock/rock-bot-manager/`（types/unify/proxy/index/client）。
- **数据库**：无变更（仅读 `providers.endpoints`）。
- **API**：无契约变更（`BotModelInfo.supportedProtocols` 字段纯新增透传）。
- **文档**：`docs/feature/CONNECTOR.md`、`docs/feature/AGENT_BOT.md` 追溯表。

## 7. 风险与依赖

- 协议标签映射：Rock 侧 `ApiProtocol` 与 `WireProtocol` 命名不同，需在 Rock 前端单独维护 `WireProtocol → 展示标签`（与 Seagull `PROTOCOL_LABELS` 对齐）。
- 老渠道无 `endpoints`：用 `resolveProviderEndpoints`（`type`+`baseUrl` 派生）兜底。
- Gemini：`resolveProviderEndpoints` 返回空（仅出站翻译），展示为空属预期。
- Rock 为独立 git 仓库，需与 Seagull 主仓库分开提交。

## 8. 备注

- 与既有 `LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN`（REQ-0124~0129）是承接关系：本计划补齐其「协议展示」缺口，不涉及协议透传/翻译主链路改动。
- Rock「LLM 代理」抽屉本轮仅展示协议列表，协议切换（radio + checklist 联动）留作后续需求。
