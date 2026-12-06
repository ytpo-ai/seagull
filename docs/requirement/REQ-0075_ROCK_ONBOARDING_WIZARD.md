# Requirement: REQ-0075 Rock onboarding 分步向导收尾

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0075 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_ONBOARDING_WIZARD_PLAN](../plan/ROCK_ONBOARDING_WIZARD_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-progress |
| 创建日期 | 2026-11-17 |
| 分支 | rock/connector-client（Rock）+ feat/rock-onboarding-wizard（Seagull） |

## 2. 需求描述

### 2.1 背景

Rock onboarding 三步流程已定义（[ROCK_ONBOARDING](../feature/ROCK_ONBOARDING.md)）。对照现状两处未对齐：

- 步骤 1（添加 key）的 `AddKeyDialog` 提交期间无 `disabled` + pending 文案，违反 [UI.md §4.2](../rules/UI.md)。
- 步骤 2（设置全局 workspace）仅有 `ensureWorkspace()` 静默默认初始化，缺少「选择/确认工作空间目录」的分步向导 step 2（REQ-0072 目标 #1 的 UI 未落地）。

### 2.2 目标

1. key 提交期间按钮 `disabled` + 「连接中…」pending 文案，防重复提交。
2. key 成功后进入 workspace 选择 step 2（本地无 workspace 时）；默认 `~/Documents/SeagullWorkspace`，可编辑/选目录，确认后持久化并初始化目录骨架。
3. workspace 选择完成后自动进入专属助理会话；已有 workspace 时跳过 step 2。

### 2.3 验收条件

- [ ] key 提交期间按钮 `disabled` + pending 文案，提交完成前不可重复点击。
- [ ] key 成功后、本地无 workspace 时进入 workspace 选择 step 2。
- [ ] workspace 默认值 `~/Documents/SeagullWorkspace`，可编辑/选择目录。
- [ ] 确认后持久化 `.rock/workspace.json` + 初始化 `tasks/`、`projects/` 骨架。
- [ ] workspace 完成后自动进入专属助理会话；已有 workspace 直接进入，不重复弹 step 2。
- [ ] 单测 + `build` 通过。

## 3. 技术方案摘要

- **`rock-workspace`**：`WorkspaceService` 新增 `defaultRoot()`（展开 `~` 的绝对默认根），供 step 2 预填。
- **`rock-onboarding`（host）**：`addKey` 移除 `ensureWorkspace()`；Remote 新增 `getWorkspaceRoot()` / `getDefaultWorkspaceRoot()` / `initializeWorkspace(rootPath)`（复用 `ctx.get('rockWorkspace')`）。
- **`rock-onboarding`（client）**：新增 `WorkspaceDialog`（step 2，默认路径 + 目录选择器 + 确认/跳过）；流程编排为 key 成功 → 读 workspace →（有）直接开专属助理 /（无）先 workspace step 2 再开专属助理。
- **UI 规范**：复用 `ui-primitives`（`Modal` / `Button` / `Input`），提交 `disabled` + pending 文案；路径走 `uiWorkspace.pickDirectory()`，无选择器时降级为可编辑默认输入。

### 影响范围

- **Rock 仓库**：`packages/rock/rock-onboarding/`（Remote + `AddKeyDialog` + 新增 `WorkspaceDialog`）、`packages/rock/rock-workspace/`（`defaultRoot()`）。
- **Seagull 仓库**：仅文档（plan / requirement / feature 追溯）。
- **数据库 / API**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0075_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 工作空间路径一旦初始化即持久化；重复启动不再次询问（与 REQ-0072 一致）。
- step 2 的「跳过」等价于「使用默认目录」：仍会 `initialize(默认)` 后进入会话，避免后续任务无 cwd。
