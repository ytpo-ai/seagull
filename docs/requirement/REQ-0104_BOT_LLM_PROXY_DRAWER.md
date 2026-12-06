# Requirement: REQ-0104_BOT_LLM_PROXY_DRAWER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0104 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_BOT_LLM_PROXY_DRAWER_PLAN](../plan/ROCK_BOT_LLM_PROXY_DRAWER_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-20 |
| 最后更新 | 2026-11-20 |

## 2. 需求描述

### 2.1 背景

Rock 的 `rock-llm-relay` 已上线（监听 `127.0.0.1:4090`，路由 `/v1/bots/{agentBotId}/chat/completions`），但入站无鉴权；同时要把某个云端 bot 接入 DSH「自定义模型 API」时，用户需手动拼写 Provider ID / API 地址 / API 密钥 / 模型 ID 等字段，易错且门槛高。

### 2.2 目标

1. `rock-llm-relay` 入站增加本地 Bearer 鉴权，key 由 Rock 生成并持久化（单个共享 key），与出站 connector key 解耦。
2. 云端 bot（claimed / assistant）卡片新增「LLM代理」按钮，点击打开右侧抽屉。
3. 抽屉按「先 Provider → 再模型」展示 DSH 模型 API 填写字段，每项带复制按钮，字段值自动生成。

### 2.3 验收条件

- [ ] `rock-llm-relay` 入站请求缺失/不符 `Authorization: Bearer <本地 key>` 时返回 401；携带正确 key 时正常转发。
- [ ] 本地 key 启动时生成并持久化到 `keyPath`（默认 `../.rock/relay-key.json`），重启后复用；出站仍用 connector key 鉴权。
- [ ] `rockLlmRelay` service 通过 `ctx.get` 可读（`getFacts()` 返回 host/port/baseUrl/apiKey）。
- [ ] `rock-bot-manager` Remote `getLlmProxy(botId)` 对云端 bot 返回清单（providerId/displayName/baseUrl/protocol/apiKey/modelId/modelName），本地 bot 返回错误或 null。
- [ ] 卡片：云端 bot（claimed/assistant）显示「LLM代理」按钮，本地 bot 不显示。
- [ ] 抽屉：Provider 5 项 + 模型字段（模型 ID = 真实模型 ID、模型名 = `{模型ID}/{bot名}`、输入类型等），每项带复制按钮。
- [ ] 相关单测/组件测试更新；Rock `typecheck` / `lint` / `test` / `build` 通过。

## 3. 技术方案摘要

- **`rock-llm-relay`**：
  - 新增 `keyPath` 配置（默认 `../.rock/relay-key.json`）；新增 `RelayKeyService`（同步读、原子写、生成 `sk-rock-<hex>`）。
  - `RockLlmRelay.handle()` 在转发前校验 `authorization` header（`Bearer <key>`），不符写 401（OpenAI 风格错误体）。
  - 转发前把请求体里的 `model` 无条件替换为 `seagull-relay`，使 Seagull 始终按 bot 绑定模型路由（忽略外部工具传入的模型）。
  - `apply()` 用 `ctx.provide('rockLlmRelay', service)` 暴露 `getFacts()`；`start()` 返回实际绑定端口供 facts 使用。
  - 出站不变：`resolveConnectorKey()` → `rockOnboarding.getRecord().key`。
- **`rock-bot-manager`**：
  - `types.ts` 增加 `LlmProxyChecklist`（`botId`/`providerId`/`displayName`/`baseUrl`/`protocol`/`apiKey`/`modelId`/`modelName`）。
  - `index.ts` 增加 `@Remote getLlmProxy(id)`：从 `ctx.get('rockLlmRelay')` 取 facts，结合 bot 信息组装；本地 bot 抛 `rockBots/unknown` 或返回 null。
  - providerId 规整为 `rock-{agentBotId}`（小写/连字符安全）；baseUrl = `${facts.baseUrl}/v1/bots/{agentBotId}`；protocol 固定 `OpenAI Chat Completions`；modelId = 真实模型 ID（`BotModelInfo.model`，仅展示；无模型时回退 `seagull-relay`）；modelName = `{modelId}/{bot名}`。
- **客户端**：
  - `RockBotManagerSection.tsx`：卡片 actions 区新增「LLM代理」按钮（`source !== 'local'` 时显示），点击调用 `remote.getLlmProxy(bot.id)` 并打开抽屉。
  - `LlmProxyDrawer.tsx`：右侧抽屉（`Modal` headless + 自定义 CSS），Provider/模型两段，字段行 `label + 等宽 value + 复制按钮`（复用 `useClipboardCopy`）。
  - `locales.ts` 增补中英文案；CSS 用 `--dsw-*` token。

### 影响范围

- **后端（Rock）**：`rock-llm-relay`、`rock-bot-manager`。
- **前端（Rock）**：`rock-bot-manager` 客户端组件 + locales + CSS。
- **数据库**：无。
- **API**：Rock 本地 `ctx.rockLlmRelay.getFacts()`；Remote `rockBots.getLlmProxy(id)`；本地 relay 入站鉴权头。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0104_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 兼容性：relay 强制鉴权是行为变更，需确认是否有外部工具已直连 `4090`。
- 安全：本地 key 明文落盘、不入日志；key 与 connector key 完全隔离。
- UI 规范：`workspace/rock/docs/rules/UI.md`。
