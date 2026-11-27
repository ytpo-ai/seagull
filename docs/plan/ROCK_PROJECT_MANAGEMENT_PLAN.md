# Plan: Rock 项目管理页 + 项目本地目录自定义

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0270 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / 项目管理） |
| 需求管理 ID | — |
| 所属项目 | Rock（`workspace/rock`，`@rock/rock-project-manager` + `@rock/rock-workspace`） |
| Agent Name | dsh |
| Agent Session | session-d233fd23-14b0-45f9-ae17-f754c9b02e03 |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-11-27 |

## 2. 背景

Rock 已通过 `GET /v1/connectors/gateway/projects?employeeId=` 同步「用户参与的项目」（后端按 `adminIds` / admin tier 过滤，即用户参与的项目），并由 `rock-workspace.syncProjects` 镜像到 `<workspaceRoot>/projects/<slug>/tasks/`。但 Rock 控制台没有项目管理页面，项目目录固定为 `projects/<slug>`，员工无法在工作台上为单个项目自定义本地工作目录。

## 3. 目标

1. 新增 Rock「项目管理」面板，UI 参考 bot 管理（页头 + 搜索 + 卡片网格 + 弹窗）。
2. 展示同步到的参与项目（`id` / `name` / `slug` + 本地目录）。
3. 支持为每个项目设置本地工作目录：默认 `<workspaceRoot>/projects/<slug>`，可 per-workbench 覆盖。
4. 覆盖值被 `rock-workspace.resolveProjectDir` / `resolveTaskPath` 采纳，自动作用于 `rock-tasks.launchSession` 的 cwd 与任务归档路径。

## 4. 执行步骤

1. [ ] **扩展 `@rock/rock-workspace`**：新增 per-project 目录覆盖（独立文件 `project-dirs.json` + `setProjectDir(projectId, dir | null)` / `projectDir(projectId)` / `defaultProjectDir(projectId)`）；`resolveProjectDir` / `resolveTaskPath` 优先用覆盖目录、回退默认 `projects/<slug>`；`syncProjects` 保持幂等、不覆盖已存目录。
2. [ ] **新增 `@rock/rock-project-manager` Host**（镜像 `rock-bot-manager`）：`RockProjectController extends TypertRemoteService`（`rockProjects` Remote），方法 `listProjects()`（同步列表 + 覆盖目录 + 默认/实际目录 + 是否覆盖）、`setProjectDir` / `resetProjectDir`、`defaultProjectDir`、`sync()`；配置 `projectsUrl` / `employeeId` / `syncIntervalMs`。
3. [ ] **新增 `@rock/rock-project-manager` Client**：`ProjectsSection.tsx`（页头 + 刷新 + 搜索 + 卡片网格 + 「设置目录」弹窗 + 重置默认）、`locales.ts`（en/zh）、`rock-project-manager.module.css`、`ProjectsPanelIcon.tsx`；注册 `PANEL_ID='rock-projects'`（`sidebar.panellist` + `main`）。
4. [ ] **注册与校验**：`rock-app/cordis.patch.yml` 新增 `rock-project-manager` 行 + 配置；`rock-workspace` / `rock-project-manager` 单测、`tsc -b`（host/client）、`oxlint`。
5. [ ] **文档**：`docs/plan/` + `docs/requirement/`（全局编号）+ `docs/development/` 落盘；更新 `docs/feature/CONNECTOR.md` 追溯表与包 README。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0154 | Rock 项目管理页 + 项目本地目录自定义 | [链接](../requirement/REQ-0154_ROCK_PROJECT_MANAGEMENT.md) | in-progress |

## 6. 关键影响点

- **后端（Seagull）**：无（gateway 已下发 `id/name/slug`）。
- **前端（Rock）**：新增项目管理面板（纯 Rock，不涉及 Seagull 主前端）。
- **数据库**：无（目录覆盖落 Rock 本地 JSON）。
- **API**：无新增后端接口；`rockWorkspace` 服务方法新增（内部）。
- **文档**：`docs/plan/`、`docs/requirement/`、`docs/development/`、`docs/feature/CONNECTOR.md`、`rock-workspace` / `rock-project-manager` README。

## 7. 风险与依赖

- `rock-tasks` 与 `rock-project-manager` 都会轮询 projects；`syncProjects` 幂等、覆盖值存独立文件，互不干扰。
- 目录覆盖影响 `rock-tasks.launchSession` 的 cwd 与归档路径（通过 `rock-workspace.resolve*` 自动生效，无需改 `rock-tasks`）。
- 中文名 slug 为空 → 回退 ObjectId 目录名（沿用 REQ-0080 已确认规则）。
- 覆盖目录设为工作区外路径时，DSH 工作区挂载（`workspaceRegistry.create`）按 realpath 规范化，软链场景可能不一致；与 REQ-0080 同等风险，本期不额外处理。

## 8. 备注

- 目录覆盖为 **Rock 本地 per-workbench** 概念，不同步云端 `Project.localDirectory`（那是 Seagull 全局单一值，语义不同）。
- Rock 为独立 git 仓库，需与 Seagull 主仓库分开提交。
