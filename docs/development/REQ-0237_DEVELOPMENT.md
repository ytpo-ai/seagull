# Development: REQ-0237_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0237_DEVELOPMENT |
| 关联 Requirement | [REQ-0237](../requirement/REQ-0237_PROJECT_MANAGEMENT_UI_OPTIMIZE.md) |
| 所属 Feature | —（foundation/project，功能文档待完善） |
| 所属 Plan | [项目管理功能重新定义](../plan/PROJECT_MANAGEMENT_REDEFINE_PLAN.md)（PLAN-0199） |
| 所属项目 | Seagull |
| Agent Name | lead（bot B0005 产品技术Leader） |
| Agent Session | session-6eb9aa8d-0b3b-4fa9-a8eb-46f5d713a9c0 |
| 开发日期 | 2026-12-15 |
| 状态 | 已完成 |

## 2. Commit 记录

| Commit | 说明 |
|--------|------|
| `f23d94fe` | refactor(frontend): 项目管理列表卡片隐藏编辑删除并隐藏编辑页本地目录 |

## 3. 实现摘要

项目管理页交互收敛：列表卡片不再提供编辑/删除入口，统一收口到详情页；项目编辑表单隐藏「本地目录」字段，但保留编辑模式加载的原值随提交回传，避免保存时清空。

## 4. 代码改动点

### 后端

无。

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/pages/ProjectList.tsx` | 卡片移除编辑/删除按钮及 `PencilIcon`/`TrashIcon` 引入；移除不再使用的 `useMutation`/`useQueryClient`、`deleteMutation`、`pendingDelete` state、`handleDelete`、`ConfirmDialog`；保留外部链接按钮、搜索/筛选/排序与点击卡片进入详情 |
| `app/frontend/src/pages/ProjectForm.tsx` | 「本地目录」输入项改为仅在新建模式（`!isEdit`）渲染；编辑模式不渲染该字段，`form.localDirectory` 仍从 `project.localDirectory` 初始化并随提交回传 |

### 数据库 / Schema

无。

## 5. 验证结果

- [x] `pnpm exec tsc --noEmit`（`app/frontend`）通过
- [x] `pnpm run build`（`tsc && vite build`，`app/frontend`）通过
- [x] 列表卡片无编辑/删除按钮；详情页编辑/删除入口未改动；新建页仍显示本地目录字段
- 单元测试：本次为纯前端展示收敛，无新增测试

## 6. 踩坑记录

- `ProjectList.tsx` 的 `Toast`/`useToast` 仍被外部链接失败提示使用，不可随删除逻辑一并移除。
- `ProjectForm.tsx` 编辑模式隐藏字段时不能把 `form.localDirectory` 置空，否则提交会覆盖原值。

## 7. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
