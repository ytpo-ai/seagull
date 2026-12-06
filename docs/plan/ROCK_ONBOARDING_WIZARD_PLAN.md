# Plan: ROCK_ONBOARDING_WIZARD_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 关联 Feature 定义 | [ROCK_ONBOARDING](../feature/ROCK_ONBOARDING.md) |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-17 |

## 2. 背景

Rock onboarding 三步流程（添加 connector key → 设置全局 workspace → 新员工引导）已定义于 [ROCK_ONBOARDING](../feature/ROCK_ONBOARDING.md)。对照定义与现状，仍有两处 gap 未对齐：

1. **A：key 提交无 pending 态**。`AddKeyDialog` 的「连接」按钮在异步 `addKey` 期间未 `disabled`，也无 pending 文案，违反 [UI.md §4.2](../rules/UI.md)（提交中禁用 + 反馈）。
2. **B：workspace 仅静默初始化**。`rock-onboarding` 的 `addKey` 成功后调用 `ensureWorkspace()` 直接落到默认根目录，缺少「设置全局 workspace」的分步向导 step 2（REQ-0072 目标 #1「选择/确认工作空间目录」未落地 UI）。

## 3. 目标

1. **A**：`AddKeyDialog` 提交期间按钮 `disabled` + 显示「连接中…」，防重复提交。
2. **B**：key 成功后进入 workspace 选择 step 2——默认 `~/Documents/SeagullWorkspace`、可编辑/选目录、确认后 `initialize(path)` 并进入专属助理会话；已有 workspace 则跳过 step 2。

## 4. 执行步骤

| # | 步骤 | 仓库 | 交付物 |
|---|------|------|--------|
| 1 | A：`AddKeyDialog` 提交 pending 禁用态 + 文案 | Rock | `AddKeyDialog.tsx` + `locales.ts` |
| 2 | B1：`rock-workspace` 暴露 `defaultRoot()` | Rock | `rock-workspace/src/service.ts` |
| 3 | B2：`rock-onboarding` Remote 增 `getWorkspaceRoot` / `getDefaultWorkspaceRoot` / `initializeWorkspace`，`addKey` 移除 `ensureWorkspace()` | Rock | `rock-onboarding/src/index.ts` |
| 4 | B3：client 增 `WorkspaceDialog`（step 2）+ 流程编排（key → workspace → 专属助理） | Rock | `rock-onboarding/src/client/*` |
| 5 | 测试 + 构建 + 文档 + 提交 | 两者 | development + feature 追溯 + commit |

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0075 | Rock onboarding 分步向导收尾（key pending + workspace 选择 step 2） | [REQ-0075_ROCK_ONBOARDING_WIZARD](../requirement/REQ-0075_ROCK_ONBOARDING_WIZARD.md) | in-progress |

## 6. 关键影响点

- **Rock 仓库（`workspace/rock`）**：`rock-onboarding`（Remote + `AddKeyDialog` + 新增 `WorkspaceDialog`）、`rock-workspace`（`defaultRoot()`）。
- **UI 规范**：[docs/rules/UI.md](../rules/UI.md)（pending 禁用、路径选择器、四态）+ [Rock UI 约定](../../workspace/rock/docs/rules/UI.md)（复用 `ui-primitives`、`--dsw-*` token、locale 字典）。

## 7. 风险与依赖

- **依赖 REQ-0072 已落地的 `rock-workspace`**：`initialize` / `rootPath` / `ensureInitialized` 已在（未提交工作树内），step 2 复用即可。
- **目录选择器**：Web 端复用 DSH `uiWorkspace.pickDirectory()`；浏览器无原生选择器时降级为可编辑文本输入（保留默认值），不阻断流程。
- **已有 key 的启动路径**：已有 key 且 onboarding 未完成时，同样按「有 workspace 跳过 / 无 workspace 先补 step 2」处理，避免重复弹 step 1。

## 8. 备注

- 分支：Rock 仓库沿用 `rock/connector-client`；文档改动在 Seagull 仓库。
