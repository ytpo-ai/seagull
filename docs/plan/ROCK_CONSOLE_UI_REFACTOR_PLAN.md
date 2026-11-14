# Plan: ROCK_CONSOLE_UI_REFACTOR_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-15 |

## 2. 背景

Rock 页面当前就是 DSH 的默认 Web 页面（`workspace/rock`，clone 自 `deepseek-ai/deepseek-harness`）：左侧导航是「会话 / 插件 / 自动化任务 / 工作区」等通用 agent 会话形态，与 Rock「本地工作台 / ConnectorClient」的定位不符。

Rock 的真实能力是：管理 agent bot、把 bot 绑定到本机 agent 工具（Codex / Pi / DSH 等）、领取并执行云端任务、上报事件、本地观测执行状态。因此要把默认 DSH 页面重构为 Rock 控制台，去掉面向「人工对话」的 agent 会话能力，改为面向「运维观测」的功能面板。

## 3. 目标

1. **去掉**：agent 会话/聊天 + 默认会话对话框、自动化任务（`ui-schedule`）、浏览更多插件（插件「发现」页签 + 「更多」菜单）、工作区/会话浏览。
2. **保留**：插件管理（系统能力）。
3. **新增**：Rock 概览面板（默认落地，展示「哪个 bot 在执行哪个任务 + 任务状态」）、任务管理面板（云端 `work_items` 队列）、工具识别页（只读，识别本机已装 agent 工具）。
4. **提升 + 扩展**：agent bot 管理提升为一级导航并支持 bot↔工具绑定编辑（bot 有执行中任务时锁定）；数据状态查询提升为一级导航。

## 4. 执行步骤

1. [ ] 导航壳裁剪：`rock-app/cordis.patch.yml` 禁用会话/自动化/市场/工作区相关插件行 + 依赖校验（boot 冒烟）。
2. [ ] Rock 品牌（`sidebar.brand.mark/name`）+ 默认落地（暂落插件面板，REQ-008 后切概览）。
3. [ ] agent bot 管理提升为一级面板 + bot↔工具绑定编辑 + 执行中锁定。
4. [ ] 数据状态查询提升为一级面板。
5. [ ] 工具识别页（探测本机已装工具 + 只读展示）。
6. [ ] Rock 概览面板 + 任务管理面板（云端队列）+ 默认落地切概览。
7. [ ] 验证（`test:gui` / `DSH_SNAPSHOT=replay test:web` / `build` / coverage）+ 提交。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-006 | Rock 控制台导航壳（裁剪 + 品牌 + 默认落地） | [CONNECTOR_REQ-006_ROCK_CONSOLE_SHELL](../requirement/CONNECTOR_REQ-006_ROCK_CONSOLE_SHELL.md) | in-progress |
| REQ-007 | Rock 控制台面板（bot 管理绑定锁定 / 数据状态查询 / 工具识别） | [CONNECTOR_REQ-007_ROCK_CONSOLE_PANELS](../requirement/CONNECTOR_REQ-007_ROCK_CONSOLE_PANELS.md) | draft |
| REQ-008 | Rock 概览与任务（概览面板 + 任务管理 + 默认落地切概览） | [CONNECTOR_REQ-008_ROCK_OVERVIEW_TASK](../requirement/CONNECTOR_REQ-008_ROCK_OVERVIEW_TASK.md) | draft |

## 6. 关键影响点

- **Rock 仓库（`workspace/rock`）**：`packages/bundle/rock-app/`（cordis patch）、`packages/rock/`（rock-bot-manager / rock-observability / seagull-identity / 新增 rock-* 插件）。
- **Seagull 后端**：无改动（任务管理复用已就绪的 `GET /v1/connectors/gateway/tasks` `pollTasks`）。
- **数据库**：无新增集合（绑定持久化复用 Rock 本地存储，如 `.rock/bots.json`）。
- **API**：Rock 侧新增 Typert Remote 面（工具清单 / 绑定读写 / 任务轮询 / 概览聚合）。
- **文档**：`docs/feature/CONNECTOR.md` 追溯表 + 本 plan + 3 个 requirement。

## 7. 风险与依赖

- **禁用插件依赖反噬**：`session-query`/`session-stats`/`session-persistence` 是 `rock-observability` 数据来源，必须保留；删除的是「聊天/会话浏览 UI」，不是 session 事件管线，逐行校验依赖。
- **概览面板的 bot↔任务关联**：采用**软关联**（按 bot 分栏：任务列表 + 本地活跃 session 标注），不加 taskId↔session 契约。
- **绑定锁定**：判定「bot 是否有 in-progress 任务」复用 `pollTasks`，不新建后端。
- **依赖**：REQ-001 的 Rock 插件（rock-bot-manager / rock-observability / seagull-identity）已就绪。

## 8. 备注

- 成本估算：约 22 人日（单人，熟悉 DSH 插件架构）。
- 分支：Rock 仓库沿用 `rock/connector-client`（代码改动）；文档改动在 Seagull 仓库。
