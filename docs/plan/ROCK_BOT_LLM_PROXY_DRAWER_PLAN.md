# Plan: ROCK_BOT_LLM_PROXY_DRAWER_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-20 |

## 2. 背景

Rock 已具备 LLM 中继能力（`rock-llm-relay`，D-034/REQ-0027），外部工具把 base_url 指向 Rock 本地端点 `http://127.0.0.1:4090/v1/bots/{agentBotId}`，由 Rock 注入溯源并转发云端 LLM Proxy。但当前有两个缺口：

1. **本地端点无鉴权**：`rock-llm-relay` 对入站请求不做任何校验，任何本机进程都能以任意 bot 身份转发请求。
2. **接入门槛高**：要把某个云端 bot 当作「DSH 自定义模型 API」接入（本仓库即 DSH fork），用户需要手动拼 Provider ID / API 地址 / API 密钥 / 模型 ID 等字段，容易填错（路径多写、末尾斜杠、模型 ID 口径等）。

产品诉求：在 bot 卡片上新增「LLM代理」按钮，点击后右侧抽屉展示「帮助填写 DSH 模型 API 定义」的全部字段，每项带复制按钮；同时 Rock 生成一个**本地 relay 鉴权 key**（与 Seagull 的 connector key 无关），入站用该 key 鉴权，出站仍用 connector key 鉴权。

## 3. 目标

1. `rock-llm-relay` 增加本地鉴权：入站请求必须携带 `Authorization: Bearer <本地 key>`，缺失/不符返回 401；本地 key 由 Rock 启动时生成并持久化（单个共享 key）。
2. 本地 key 与出站 connector key 完全解耦：入站校验用本地 key，转发云端仍用 `rockOnboarding` 的 connector key。
3. bot 卡片（仅云端 bot：claimed / assistant）新增「LLM代理」按钮，打开右侧抽屉。
4. 抽屉按「先 Provider → 再模型」顺序展示 DSH 模型 API 字段，每项带复制按钮，字段值自动生成。

## 4. 执行步骤

1. [ ] REQ-0104：`rock-llm-relay` 增加 `keyPath` 配置 + 本地 key 生成/持久化/读取；`handle()` 校验入站 Bearer；`ctx.provide('rockLlmRelay', service)` 暴露 `getFacts()`（host/port/baseUrl/apiKey）。
2. [ ] REQ-0104：`rock-bot-manager` 增加 Remote `getLlmProxy(botId)`，组装清单数据（providerId / displayName / baseUrl / protocol / apiKey / modelId）；仅云端 bot 可返回。
3. [ ] REQ-0104：客户端卡片加「LLM代理」按钮 + 右侧抽屉组件（`LlmProxyDrawer`），字段行 label + 等宽 value + 复制按钮；补 locales 中英文案 + CSS token；`RockBotManagerSectionInjected` 增补 `getLlmProxy`。
4. [ ] REQ-0104：测试（relay 鉴权单测 + bot-manager 组装单测 + 组件测试）。
5. [ ] 验证（Rock `build` / `typecheck` / `lint` / 相关 test + 手动 boot 观察）+ 文档 + 提交。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0104 | bot 卡片 LLM代理抽屉 + relay 本地鉴权 | [REQ-0104_BOT_LLM_PROXY_DRAWER](../requirement/REQ-0104_BOT_LLM_PROXY_DRAWER.md) | in-progress |

## 6. 关键影响点

- **Rock 仓库（`workspace/rock`）**：
  - `packages/rock/rock-llm-relay`：`index.ts`（Config 增加 `keyPath`、`ctx.provide` service）、`relay.ts`（入站 Bearer 校验）、`types.ts`（service facts 类型）、新增 `key-service.ts`（key 生成/持久化）。
  - `packages/rock/rock-bot-manager`：`index.ts`（Remote `getLlmProxy`）、`types.ts`（`LlmProxyChecklist`）、`client/RockBotManagerSection.tsx`（按钮 + 抽屉接线）、`client/LlmProxyDrawer.tsx`（新组件）、`client/locales.ts`、`client/rock-bot-manager.module.css`。
- **Seagull 后端 / 数据库**：无改动。
- **文档**：`docs/plan/` + `docs/requirement/` + `docs/feature/CONNECTOR.md` 追溯表 + `rock-llm-relay` / `rock-bot-manager` README。

## 7. 风险与依赖

- **鉴权会改变现有行为**：relay 一旦强制鉴权，任何已直连 `4090` 的外部工具（Codex 等）都必须带上新 key，否则 401。需确认当前是否有外部工具已直连 relay。
- **无现成 Drawer 组件**：用 `Modal` headless + 自定义 CSS 做右侧抽屉，遵守 `workspace/rock/docs/rules/UI.md`（复用 `ui-primitives` + `--dsw-*` token，禁裸 HTML）。
- **本地 key 明文落盘**：`.rock/relay-key.json`，与 `connector-key.json` 处理方式一致，key 不写入日志。
- **模型 ID 口径**：抽屉「模型 ID」填 bot 的真实模型 id（`BotModelInfo.model`，仅展示），「模型名」填 `{模型ID}/{bot名}`；模型缺失时回退占位符 `seagull-relay`。`rock-llm-relay` 转发时无条件把请求体 `model` 替换为 `seagull-relay`，Seagull 始终按 bot 绑定模型路由（忽略外部工具传入的模型）。

## 8. 备注

- 分支：Rock 仓库沿用 `rock/connector-client`；文档改动在 Seagull 仓库（当前分支 `refactor/project-ui-standardize`）。
- UI 规范：`workspace/rock/docs/rules/UI.md`。
- 抽屉字段顺序严格遵循用户清单：Provider 5 项 → 模型定义（模型 ID + 模型名 + 输入类型等）。
