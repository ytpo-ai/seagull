# Plan: 项目列表页新增刷新按钮

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0309 |
| 所属 Feature | —（foundation/project，功能文档待完善） |
| 所属项目 | Seagull |
| 分支 | `PLAN-0309/feat/project-list-refresh` |
| Agent Name | dsh |
| Agent Session | session-c6204fb8-23d9-4097-b826-fd7473ce5331 |
| 状态 | approved |
| 优先级 | low |
| 创建日期 | 2026-12-25 |

## 2. 背景

项目列表页（`/projects`）目前没有手动刷新入口：新增/变更项目后，若 `react-query` 缓存未自动失效，用户需手动刷新浏览器才能看到最新列表。需要一个显式的「刷新」按钮，让用户一键重新拉取项目列表。

## 3. 目标

在项目列表页工具栏新增「刷新」按钮，点击后重新拉取项目列表数据，并给出拉取中的 loading 反馈。

## 4. 执行步骤

1. [ ] 在 `ProjectList.tsx` 引入 `ArrowPathIcon`（追加到现有 `@heroicons/react/24/outline` import）。
2. [ ] 在 `useQuery` 解构中追加 `isFetching`（当前已解构 `refetch`）。
3. [ ] 在工具栏（Toolbar 区域）新增「刷新」按钮：`onClick` 调用 `refetch()`，用 `isFetching` 呈现 loading/disabled。
4. [ ] 本地验证：前端 tsc/build 通过 + 页面手动点击刷新验证。

## 5. 文件级实施指导

| 文件（修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/frontend/src/pages/ProjectList.tsx` | ① import 追加 `ArrowPathIcon`；② `useQuery` 解构追加 `isFetching`；③ 在 Toolbar 的搜索/筛选 `div`（约 102-126 行）追加一个刷新 `Button`，`onClick={() => refetch()}`、`loading={isFetching}`，内含 `ArrowPathIcon` + 文案「刷新」 | 无后端/接口改动，复用 `projectService.getProjects()` 与已解构的 `refetch`；`Button` 组件已支持 `loading`/`size`/`variant` | 工具栏出现「刷新」按钮；点击后列表重新拉取；拉取中按钮呈 loading/disabled |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0269 | 项目列表页新增刷新按钮 | [链接](../requirement/REQ-0269_PROJECT_LIST_REFRESH_BUTTON.md) | draft |

## 7. 关键影响点

- **后端**：无
- **前端**：仅 `ProjectList.tsx`（单文件，展示层）
- **数据库**：无
- **API**：无（复用 `GET /projects`）
- **文档**：plan + requirement + development + dailylog

## 8. 风险与依赖

- 无。仅前端展示层改动，复用现有 `refetch`，风险极低。

## 9. 备注

- 该页当前已在 `useQuery` 解构 `refetch`，仅错误态「重试」按钮用到；本 plan 复用同一 `refetch`，不新增查询逻辑。
