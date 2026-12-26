# Requirement: REQ-0271_DRAWER_WIDTH_UNIFICATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0271 |
| 所属 Feature | 前端 UI 一致性（跨模块） |
| 所属 Plan | [DRAWER_WIDTH_UNIFICATION_PLAN](../plan/DRAWER_WIDTH_UNIFICATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-74c1441d-30cf-48d3-91f4-560dc31152be |
| 状态 | draft |
| 创建日期 | 2026-12-26 |
| 最后更新 | 2026-12-26 |

## 2. 需求描述

### 2.1 背景

seagull 前端抽屉宽度散乱（`max-w-md/lg/xl/2xl/3xl`、`max-w-[50vw]`、`w-[80%]`、`sm:w-[90vw] lg:w-[62vw]` 混用），需统一为三档。

### 2.2 目标

- `Sheet` 组件支持 `size` 预设：`narrow`（1/3 = 33.333vw）、`medium`（1/2 = 50vw）、`wide`（2/3 = 66.667vw），默认 `medium`。
- 全部 23 处抽屉对齐三档；其中 4 个自定义内联抽屉迁移到 `Sheet`。
- WorkQueue「编辑任务/需求」抽屉宽度 = 中（1/2）。

### 2.3 验收条件

- [ ] `Sheet` 支持 `size="narrow|medium|wide"`，三档宽度分别 33.333vw / 50vw / 66.667vw。
- [ ] 所有 `Sheet` 调用点改用 `size`，无 `width` 残留。
- [ ] 4 个内联抽屉（Memos / MessageCenter / Scheduler / Skills）已迁移到 `Sheet` 且功能（复制 / 编辑 / 触发 / Tab）无回归。
- [ ] WorkQueue 编辑任务/需求抽屉宽度为 1/2。
- [ ] `app/frontend` 下类型检查 + 构建（`tsc && vite build`）通过。

## 3. 技术方案摘要

详见 [plan 文件级实施指导](../plan/DRAWER_WIDTH_UNIFICATION_PLAN.md)。核心：`Sheet.tsx` 以 `size` 枚举映射 Tailwind 宽度类，替代 `width`；调用点按「窄=轻量确认、中=常规表单、宽=详情/复杂内容」分配。

### 影响范围

- **后端**：无
- **前端**：`Sheet.tsx` + 15 个使用方文件
- **数据库**：无
- **API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0271_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 分支：`PLAN-0310/refactor/ui-drawer-width-unify`
- 风险：迁移内联抽屉时须保留自定义头部操作，禁止丢弃功能。
