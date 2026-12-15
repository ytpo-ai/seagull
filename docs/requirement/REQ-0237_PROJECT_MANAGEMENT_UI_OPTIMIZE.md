# Requirement: REQ-0237_PROJECT_MANAGEMENT_UI_OPTIMIZE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0237 |
| 所属 Feature | —（foundation/project，功能文档待完善） |
| 所属 Plan | [PROJECT_MANAGEMENT_REDEFINE_PLAN](../plan/PROJECT_MANAGEMENT_REDEFINE_PLAN.md)（PLAN-0199） |
| 所属项目 | Seagull |
| Agent Name | lead（bot B0005 产品技术Leader） |
| Agent Session | session-eb30f911-78c6-4697-ad4d-a87cb7e27c3f |
| 关联 Commit | `029e2ed1 docs(plan): PLAN-0199 enhance + REQ-0237 项目管理页 UI 优化` |
| 状态 | done |
| 创建日期 | 2026-12-15 |
| 最后更新 | 2026-12-15 |

## 2. 需求描述

### 2.1 背景

Seagull 前端「项目管理」页面存在两处交互冗余：

- 项目列表卡片右上角同时提供「编辑」「删除」按钮，与项目详情页 header 的「编辑」「删除」重复，列表页信息噪音较大。
- 项目编辑表单展示「本地目录」字段，而该字段在编辑场景下不需要修改（日常编辑不涉及本地路径）。

### 2.2 目标

1. 列表卡片隐藏「编辑」「删除」按钮，只保留进入详情等浏览操作；编辑/删除统一收口到详情页。
2. 项目编辑页前端隐藏「本地目录」字段；编辑保存不得清空或改写原 `localDirectory` 值。

### 2.3 验收条件

- [x] `/projects` 卡片上不再显示编辑、删除按钮；点击卡片仍进入项目详情；外部链接按钮保留。
- [x] 项目详情页 header 的编辑、删除入口与删除二次确认正常。
- [x] `/projects/:id/edit` 编辑表单不渲染「本地目录」字段；保存后 `project.localDirectory` 保持原值。
- [x] 新建项目页（`/projects/new`）仍显示并可填写「本地目录」字段。
- [x] 前端类型检查 / 构建通过；`ProjectList.tsx` 无未使用的变量、import。

## 3. 技术方案摘要

纯前端调整，文件级改动见 [PLAN-0199 § Enhance 增补](../plan/PROJECT_MANAGEMENT_REDEFINE_PLAN.md#enhance-增补2026-12-15)。

### 影响范围

- **后端**：无
- **前端**：`app/frontend/src/pages/ProjectList.tsx`、`app/frontend/src/pages/ProjectForm.tsx`（`ProjectDetail.tsx` 确认无需改动）
- **数据库**：无
- **API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0237_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 范围口径：「隐藏本地目录字段」仅作用于**编辑模式**；新建模式保留该字段。
- 编辑模式隐藏字段时保留 `form.localDirectory` 原值并随提交回传，避免保存时被置空。
- 列表卡片仅隐藏编辑/删除按钮，外部链接按钮与搜索/筛选/排序不受影响。
