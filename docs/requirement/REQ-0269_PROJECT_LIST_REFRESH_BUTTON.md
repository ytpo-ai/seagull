# Requirement: REQ-0269 项目列表页刷新按钮

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0269 |
| 所属 Feature | —（foundation/project，功能文档待完善） |
| 所属 Plan | [PROJECT_LIST_REFRESH_BUTTON_PLAN](../plan/PROJECT_LIST_REFRESH_BUTTON_PLAN.md)（PLAN-0309） |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-c6204fb8-23d9-4097-b826-fd7473ce5331 |
| 状态 | draft |
| 创建日期 | 2026-12-25 |
| 最后更新 | 2026-12-25 |

## 2. 需求描述

### 2.1 背景

项目列表页（`/projects`）无手动刷新入口，项目变更后需刷新浏览器才能看到最新数据。

### 2.2 目标

在项目列表页工具栏新增「刷新」按钮，一键重新拉取项目列表并给出 loading 反馈。

### 2.3 验收条件

- [ ] 工具栏出现「刷新」按钮（带刷新图标）。
- [ ] 点击后重新拉取项目列表（`projectService.getProjects()`）。
- [ ] 拉取中按钮呈 loading/disabled，拉取完成后恢复可点。

## 3. 技术方案摘要

复用 `ProjectList.tsx` 中 `useQuery` 已解构的 `refetch`，追加 `isFetching`，在工具栏新增一个 `Button`（`loading={isFetching}`）触发 `refetch()`。

### 影响范围

- **后端**：无
- **前端**：`app/frontend/src/pages/ProjectList.tsx`
- **数据库**：无
- **API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0269_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 无后端改动；纯前端展示层。
