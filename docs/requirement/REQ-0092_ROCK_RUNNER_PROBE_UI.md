# Requirement: REQ-0092_ROCK_RUNNER_PROBE_UI

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0092 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_RUNNER_PROBE_LLM_PLAN](../plan/ROCK_RUNNER_PROBE_LLM_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-19 |
| 最后更新 | 2026-11-19 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

`rock-tool-inventory` 的 `ToolInventorySection.tsx` 用裸 `<table>` 渲染，违反 `workspace/rock/docs/rules/UI.md`（§5：禁裸写原生控件；§2：复用 `ui-primitives` + `--dsw-*` token）。且面板无「检测」动作、无运行状态展示、无 LLM 探测过程展示。

### 2.2 目标

1. 面板展示每个执行器的「安装 + 启动」状态（`StateDot`：running / installed / missing）+ 版本 + 安装文档入口。
2. 「检测 / 重新检测」主操作：一次探测全部执行器，探测中 pending + 可取消。
3. **LLM 运行过程展示**：内联流式转录（助理消息 + shell 工具调用/结果），并提供「在会话中查看」跳转专属助理会话看完整过程。
4. UI 遵循 `docs/rules/UI.md`：复用 `AnimatedRows` / `DisclosureRow` / `StateDot` / `Tag` / `Button`，补 loading / empty / error / retry，明暗双主题，文案 i18n（中英），CSS 走 `--dsw-*` token。

### 2.3 验收条件

- [ ] 去掉裸 `<table>`，改用 `ui-primitives`（`AnimatedRows`/`DisclosureRow` + `StateDot` + `Tag`/`Button`）。
- [ ] 每个执行器显示状态（running / installed / missing）+ 版本 + 安装文档入口（缺安装时）。
- [ ] 「检测 / 重新检测」按钮触发一次全量探测，探测中禁用 + pending 文案。
- [ ] 内联实时转录显示 assistant 消息 + shell 工具调用/结果，随探测更新。
- [ ] 「在会话中查看」跳转到专属助理会话。
- [ ] loading / empty / error / retry 四态齐备；文案走 `locales.ts`（中英）；CSS 无字面色值/字号（走 `--dsw-*`）。

## 3. 技术方案摘要

- **组件重构**：`ToolInventorySection.tsx` 用 `AnimatedRows` 渲染执行器行（`StateDot` 状态 + 版本 + 安装链接），探测转录区用 `DisclosureRow`/列表渲染 `assistant.message` / `tool.call` / `tool.result`。
- **数据轮询**：沿用 `rock-tasks` 的 `setInterval` 轮询 `detectState()`，探测中拉取过程记录并流式渲染；结束后停止轮询并刷新状态列表。
- **跳转**：面板 inject 注入 `uiWorkspace`，「在会话中查看」调用 `openSession(sessionId)` / `startSession`（探测会话已 attach 到工作区）。
- **i18n**：新增 `rock-tool-inventory` 的 locale 键（状态、检测、查看会话、转录标题等）。

### 影响范围

- **Rock 仓库**：`rock-tool-inventory`（`client/ToolInventorySection.tsx` + `client/index.ts` + `locales.ts` + CSS）。
- **Seagull 后端**：无。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0092_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- UI 规范：`workspace/rock/docs/rules/UI.md`（复用 `ui-primitives` + `--dsw-*` token，禁裸 HTML）。
- 组件目录：`workspace/rock/packages/client/ui-primitives/README.md#component-catalog`。
