# Requirement: CONNECTOR_REQ-007_ROCK_CONSOLE_PANELS

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-007 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_CONSOLE_UI_REFACTOR_PLAN](../plan/ROCK_CONSOLE_UI_REFACTOR_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | done |
| 创建日期 | 2026-11-15 |
| 最后更新 | 2026-11-15 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

REQ-006 裁剪了导航壳。本需求把三个现有/新增能力落成一级导航面板：agent bot 管理（含 bot↔工具绑定）、数据状态查询、工具识别。

### 2.2 目标

1. **agent bot 管理**：`rock-bot-manager` 从 `settings.section` 提升为一级面板（`sidebar.panellist` + `main`）；支持 bot↔工具绑定编辑；当 bot 有执行中任务时锁定不可改。
2. **数据状态查询**：`rock-observability` 从 `settings.section` 提升为一级面板。
3. **工具识别页**（只读）：识别本机已装 agent 工具（Codex / Pi / OpenCode / DSH / Claude Code 等）并展示（是否安装、版本）。

### 2.3 验收条件

- [ ] 左侧导航出现「Agent Bot 管理」「数据状态查询」「工具识别」三个一级入口，点击打开对应面板。
- [ ] bot 管理页可 CRUD 本地 bot，并可编辑每个 bot 绑定的工具。
- [ ] 某 bot 存在 in-progress 任务时，其绑定控件锁定并显示原因。
- [ ] 数据状态查询面板展示本地 session 的轮数/步数/token（复用现有 Remote）。
- [ ] 工具识别页只读展示本机已装工具及版本，无编辑入口。
- [ ] 相关单测/组件测试通过（覆盖绑定锁定判定）；`test:gui` 通过。

## 3. 技术方案摘要

- **bot 管理提升 + 绑定**：
  - 复用 `rock-bot-manager` 的 Remote（`listBots/createBot/updateBot/removeBot`）与 `RockBotManagerSection`，改为注册 `sidebar.panellist` + `main`（参照 `ui-plugin-manager` 的 `PANEL_ID`/`main` keyed slot 模式）。
  - 新增绑定 Remote：读/写 bot↔工具绑定（运行时持久化，落本地存储，如 `.rock/bots.json`），并让 `seagull-identity.renderAgents()` 消费运行时绑定（替换静态 cordis `bindings`）。
  - 锁定：Remote 增加 `activeTask(botId)`（或复用任务轮询），bot 有 `in-progress` 任务时前端禁用绑定控件。
- **数据状态查询提升**：`rock-observability` 同模式提升，复用 `rows()` Remote。
- **工具识别**：新增 `packages/rock/rock-tool-inventory`：host 侧探测已装工具（subprocess `which`/`--version`），暴露 Remote 只读清单；client 面板只读表格展示。

### 影响范围

- **Rock 仓库**：`rock-bot-manager`（提升 + 绑定 + 锁定）、`rock-observability`（提升）、新增 `rock-tool-inventory`；`seagull-identity`（绑定运行时化）。
- **Seagull 后端**：无（绑定锁定复用 `pollTasks` 判定）。
- **数据库**：无新增集合（绑定随本地 bot 存储持久化）。
- **API**：Rock 侧新增 Typert Remote（绑定读写 / 工具清单）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-007_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|------|------|
| — | — | — |

## 5. 备注

- **风险**：把静态 `bindings` 升级为运行时可改会动 `seagull-identity` 的 `renderAgents()` 与 agent-loop 重渲染链路，是最需仔细设计的一环。
- **约束**：绑定编辑与锁定逻辑集中在 bot 管理页；工具识别页只读。
- **依赖**：REQ-006 导航壳已落地。
