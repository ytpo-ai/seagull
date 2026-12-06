# Development: REQ-0143_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0143_DEVELOPMENT |
| 关联 Requirement | [REQ-0143_BOT_CHANNEL_PROTOCOL_DISPLAY](../requirement/REQ-0143_BOT_CHANNEL_PROTOCOL_DISPLAY.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [BOT_CHANNEL_PROTOCOL_DISPLAY_PLAN](../plan/BOT_CHANNEL_PROTOCOL_DISPLAY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-fedd2126-2e24-427d-82ff-109c1cc6a6fe |
| 开发日期 | 2026-11-26 |
| 状态 | 已完成 |

## 2. 实现摘要

把「Bot 绑定渠道支持的 wire 协议」作为一份从渠道 `Provider.endpoints` 派生的列表，下放到三处展示：

1. **后端**：`seat-claim.service.ts` 的 `BotModelInfo` 新增 `supportedProtocols?: WireProtocol[]`，按 `model.providerId`（回退 `model.provider` vendor key / `presetKey` / `name`）批量解析渠道，用 `resolveProviderEndpoints` 取 `Object.keys(endpoints)` 作为支持协议，随 `/claims`（认领 + 专属助理）下发。
2. **Rock**：`rock-bot-manager` 的 `BotModelInfo` / `BotRow` / `LlmProxyChecklist` 透传 `supportedProtocols`；`BotDetailDrawer` 与 `LlmProxyFields` 分别展示协议列表（仅展示，不做切换）；新增 `client/wire-protocol.ts` 做 `WireProtocol → 展示标签` 映射 + 双语 i18n。
3. **Seagull 前端**：`useAgentDetail.ts` 由渠道 `endpoints` 计算 `channelProtocols`（含 `type` 派生兜底），`AgentDetail.tsx` 传入 `BasicInfoTab`（该字段渲染逻辑此前已就绪）。

## 3. 代码改动点

### 后端（Seagull）

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/connectors/seat-claim/seat-claim.service.ts` | 注入 `Provider` model；`BotModelInfo.supportedProtocols`；`loadProviders` 批量解析渠道 + `resolveProviderFromMap` + `supportedProtocolsOfProvider`（`resolveProviderEndpoints` 派生） |
| `app/backend/apps/agents/src/modules/connectors/seat-claim/seat-claim.service.spec.ts` | 补充 provider 模型 mock + 3 个 `supportedProtocols` 解析用例 |

### 前端（Seagull）

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/components/agent-detail/hooks/useAgentDetail.ts` | 新增 `PROVIDER_TYPE_TO_WIRE_PROTOCOL` + `channelProtocols` 计算（`endpoints` 优先，`type` 回退） |
| `app/frontend/src/pages/AgentDetail.tsx` | 解构 `channelProtocols` 并传入 `BasicInfoTab` |

### Rock（`workspace/rock`）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-bot-manager/src/types.ts` | `BotModelInfo` / `BotRow` / `LlmProxyChecklist` 增 `supportedProtocols?: string[]` |
| `packages/rock/rock-bot-manager/src/unify.ts` | `cloudRow` 透传 `supportedProtocols` 到 `BotRow` |
| `packages/rock/rock-bot-manager/src/proxy.ts` | `buildLlmProxyChecklist` 接收并写入 `supportedProtocols` |
| `packages/rock/rock-bot-manager/src/index.ts` | `getLlmProxy` 传入 `ref.model.supportedProtocols` |
| `packages/rock/rock-bot-manager/src/client/BotDetailDrawer.tsx` | 模型卡片新增「支持的协议」字段 |
| `packages/rock/rock-bot-manager/src/client/LlmProxyFields.tsx` | 代理抽屉展示协议列表 |
| `packages/rock/rock-bot-manager/src/client/wire-protocol.ts` | 新增 `wireProtocolLabel` 映射（WireProtocol → 标签） |
| `packages/rock/rock-bot-manager/src/client/locales.ts` | 新增 `detail.supportedProtocols` / `proxy.supportedProtocols` / `wireProtocol.*` 双语 key |
| `tests/*` | `proxy` / `unify` / `bot-detail-drawer` / `llm-proxy-fields` 补 `supportedProtocols` 断言 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 无 | 仅读 `providers.endpoints`，无 schema 变更 |

## 4. 验证结果

- [x] 单元测试通过（Seagull seat-claim 20 tests；Rock rock-bot-manager 63 tests）
- [x] Lint / TypeCheck 通过（Seagull 后端 + 前端 `tsc --noEmit`；Rock host/client typecheck；Rock oxlint 0 error）
- [x] 功能验证通过（三处展示的渲染与数据流已由单测/组件测试覆盖）
- 验证说明：老渠道无 `endpoints` 时按 `type` 派生默认协议；`gemini` 派生为空展示为空，均有断言覆盖。

## 5. 踩坑记录

- **Rock pre-commit oxlint `max-len(140)`**：`buildLlmProxyChecklist` 增加参数后单行签名超长，需拆成多行签名才能过 `lint (staged)` hook。
- **跨仓库提交**：Seagull 与 Rock 为两个独立 git 仓库，且各自存在其他会话遗留的未提交改动；按「精确 `git add <具体文件>`」只提交本次 REQ-0143 相关文件，避免误提交。

## 6. 关联 Fix

无。
