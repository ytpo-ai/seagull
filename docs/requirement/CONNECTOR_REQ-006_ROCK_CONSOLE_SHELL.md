# Requirement: CONNECTOR_REQ-006_ROCK_CONSOLE_SHELL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-006 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_CONSOLE_UI_REFACTOR_PLAN](../plan/ROCK_CONSOLE_UI_REFACTOR_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-15 |
| 最后更新 | 2026-11-15 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

Rock 页面当前是 DSH 默认 Web 页面，左侧导航为「会话 / 插件 / 自动化任务 / 工作区」等。要重构为 Rock 控制台，第一步是裁剪导航壳：去掉面向人工对话的 agent 会话能力与无关入口，保留插件管理，并打上 Rock 品牌、确定默认落地视图。

### 2.2 目标

1. 去掉 agent 会话/聊天（默认会话对话框）与工作区/会话浏览。
2. 去掉自动化任务（`ui-schedule`）。
3. 去掉「浏览更多插件」（插件「发现」页签 `ui-plugin-market` + 「更多」菜单 `ui-entry-customization`）。
4. 保留插件管理（`ui-plugin-manager`）与设置壳。
5. 打上 Rock 品牌（`sidebar.brand.mark` / `sidebar.brand.name`）。
6. 默认落地视图（暂落插件面板，REQ-008 切为概览）。

### 2.3 验收条件

- [ ] Rock Web 启动后左侧导航只出现 Rock 控制台入口（插件等），无「会话 / 工作区 / 自动化任务 / 浏览更多插件」入口。
- [ ] 无默认会话对话框；应用打开即落在默认面板，不进入聊天视图。
- [ ] 插件管理（安装/启用/停用/移除 bundle）功能可用。
- [ ] 保留 `session-query`/`session-stats`/`session-persistence`（`rock-observability` 数据源），boot 不失败。
- [ ] Rock 品牌 mark/name 生效。
- [ ] `test:gui` 通过；`DSH_SNAPSHOT=replay pnpm run test:web` 相关 smoke 通过；`build` 通过。

## 3. 技术方案摘要

- 在 `packages/bundle/rock-app/cordis.patch.yml` 中以 `disabled: true` 覆盖（不删行）目标插件行：
  - 会话/聊天：`ui-chat`、`ui-conversation`、`ui-model-selection`、`ui-approval`、`ui-input-trigger`、`ui-commands`、`ui-skill`、`ui-reference`、`ui-permission`、`ui-agent-preset`、`ui-message-feedback`、`ui-user-questions`、`ui-trajectory`、`ui-plan`、`ui-goal`、`ui-attachment`、`ui-file-drag`、`ui-jobs` 等。
  - 工作区/会话浏览：`ui-workspace`、`ui-sidebar-files`、`ui-sidebar-terminal`、`ui-sidebar-documentpreview`、`ui-open-in-app` 等。
  - 团队/子代理：`ui-agent-team`、`ui-subagent`。
  - 自动化任务：`ui-schedule`。
  - 市场/更多菜单：`ui-plugin-market`、`ui-entry-customization`。
- 新增 Rock 品牌 client 插件（或复用 `ui-brand-official` 的 slot 覆盖），注册 `sidebar.brand.mark`/`sidebar.brand.name`。
- 默认落地：确保无会话视图后布局落在 `plugins` 面板（后续 REQ-008 切 `overview`）。
- 精确禁用清单 + 依赖反噬以 boot 冒烟验证为准（被禁插件的 `inject` 不得喂给保留插件）。

### 影响范围

- **Rock 仓库**：`packages/bundle/rock-app/cordis.patch.yml`、新增 `packages/rock/rock-brand`（或等价）client 插件。
- **Seagull 后端**：无。
- **数据库**：无。
- **API**：无（纯客户端组合 + bundle patch）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-006_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **风险**：禁用插件依赖反噬（Cordis 启动失败），需 boot 冒烟逐步收敛。
- **约束**：删除「聊天/会话浏览 UI」，不删 session 事件管线；`ui-session`/`ui-session-status` 是否保留以 `rock-observability` 数据路径为准。
- **依赖**：REQ-001 已就绪的 Rock 插件。
