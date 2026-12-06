# Requirement: REQ-0088_ROCK_BOT_UI_COMPLIANCE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0088 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_BOT_CARD_INFO_AND_INTERACTION_PLAN](../plan/ROCK_BOT_CARD_INFO_AND_INTERACTION_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-11-19 |
| 最后更新 | 2026-11-19 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

对照 `workspace/rock/docs/rules/UI.md` 复核发现三类合规缺口：

1. §5：表单 `provider` 用自由文本 `Input`，但 provider 是 `cloud-llm-adapter` 注册的 route id，应下拉选择。
2. §2：CSS 模块含字面 `font-size` / `gap` / `padding` 等手写数值，未走 `--dsw-*` token。
3. §5：重绑/删除禁用未用 `disabledReason`，用户看不到禁用原因。

### 2.2 目标

1. provider 字段改为下拉（registered providers）；model 保持自由文本。
2. CSS 字面字号/间距/内边距改为 `--dsw-*` token / 排版角色。
3. 禁用按钮用 `disabledReason`（或 `Tooltip`）承载禁用原因。

### 2.3 验收条件

- [ ] provider 字段为 `Menu` / 下拉，选项来自 registered providers。
- [ ] CSS 模块不再有字面 px 字号/间距（改 token / 排版角色）。
- [ ] 重绑/删除禁用时展示禁用原因（如「运行中」「专属助理不可重绑」）。
- [ ] 复用 `ui-primitives`，明暗双主题无回归。

## 3. 技术方案摘要

- **provider 下拉**：`rock-bot-manager` 增加 providers 数据源（新增 Remote 读 `cloud-llm-adapter` 注册的 provider route id，或复用现有 provider 列表），表单 `provider` 由 `Input` 改为 `Menu`。
- **CSS token 化**：`rock-bot-manager.module.css` 中字面字号/间距/内边距替换为 `--dsw-*` token 或排版角色。
- **disabledReason**：重绑/删除按钮的禁用原因用 `Menu/MenuItemButton` 的 `disabledReason` 或 `Tooltip` 承载。

### 影响范围

- **Rock 仓库**：`rock-bot-manager`（`RockBotManagerSection.tsx` + `index.ts` + CSS + `locales.ts`）。
- **Seagull 后端**：无。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0088_DEVELOPMENT.md) | done |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- provider 下拉数据源 = `ctx.llm.listProviders()`（已注册 provider 路由）；无 provider 时下拉为空。
- UI 规范：`workspace/rock/docs/rules/UI.md`。
