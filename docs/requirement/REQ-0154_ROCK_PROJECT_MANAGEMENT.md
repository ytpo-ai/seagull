# Requirement: REQ-0154_ROCK_PROJECT_MANAGEMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0154 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_PROJECT_MANAGEMENT_PLAN](../plan/ROCK_PROJECT_MANAGEMENT_PLAN.md) |
| 需求管理 ID | — |
| Agent Name | dsh |
| Agent Session | session-d233fd23-14b0-45f9-ae17-f754c9b02e03 |
| 状态 | in-progress |
| 创建日期 | 2026-11-27 |
| 最后更新 | 2026-11-27 |

## 2. 需求描述

### 2.1 背景

Rock 已通过 `GET /v1/connectors/gateway/projects?employeeId=` 同步「用户参与的项目」并镜像到 `<workspaceRoot>/projects/<slug>/tasks/`，但控制台没有项目管理页面，项目本地目录固定为 `projects/<slug>`，员工无法为单个项目自定义工作目录。

### 2.2 目标

- 新增 Rock「项目管理」面板，UI 参考 bot 管理。
- 展示同步到的参与项目（`id` / `name` / `slug` + 本地目录）。
- 支持为每个项目设置本地工作目录：默认 `<workspaceRoot>/projects/<slug>`，可 per-workbench 覆盖，并可重置回默认。
- 覆盖值被 `rock-workspace.resolveProjectDir` / `resolveTaskPath` 采纳，自动作用于任务 cwd 与归档路径。

### 2.3 验收条件

- [ ] Rock 左侧导航出现「项目管理」入口，打开后面板展示同步到的参与项目列表（含刷新按钮 + 搜索）。
- [ ] 每个项目卡片展示名称、slug（无 slug 回退 projectId）与当前本地目录。
- [ ] 可通过「设置目录」为项目指定自定义工作目录（含默认值预填/目录选择），并持久化到 Rock 本地（`project-dirs.json`）。
- [ ] 可「重置为默认」清除覆盖，目录回退到 `<workspaceRoot>/projects/<slug>`。
- [ ] `resolveProjectDir` / `resolveTaskPath` 优先使用覆盖目录；无覆盖时回退默认目录。
- [ ] `rock-tasks` 任务会话 cwd 与归档路径随覆盖目录生效（无需改 `rock-tasks`）。
- [ ] `syncProjects` 幂等，重同步不清除已存覆盖目录。
- [ ] `rock-workspace` / `rock-project-manager` 单测 + typecheck + lint 通过。

## 3. 技术方案摘要

- **目录覆盖**：`rock-workspace` 新增 `project-dirs.json`（`Record<projectId, string>`），`setProjectDir` / `projectDir` / `defaultProjectDir`；`resolveProjectDir` / `resolveTaskPath` 优先覆盖目录、回退 `projects/<slug>`；`syncProjects` 幂等保留覆盖。
- **项目管理面板**：新增 `@rock/rock-project-manager`（Host `RockProjectController extends TypertRemoteService` + Client `ProjectsSection`），镜像 `rock-bot-manager` 结构；`listProjects` / `setProjectDir` / `resetProjectDir` / `defaultProjectDir` / `sync` Remote。
- **注册**：`rock-app/cordis.patch.yml` 新增 `rock-project-manager` 行 + `projectsUrl` / `employeeId` 配置。

### 影响范围

- **后端（Seagull）**：无。
- **前端（Rock）**：新增 `rock-project-manager` 面板；`rock-workspace` 服务扩展。
- **数据库**：无（目录覆盖落 Rock 本地 JSON）。
- **API**：无新增后端接口；`rockWorkspace` 服务方法新增（内部）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0154_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 目录覆盖为 Rock 本地 per-workbench 概念，不同步云端 `Project.localDirectory`。
- 中文名 slug 为空 → 回退 ObjectId 目录名（沿用 REQ-0080 规则）。
- Rock 为独立 git 仓库，需与 Seagull 主仓库分开提交。
