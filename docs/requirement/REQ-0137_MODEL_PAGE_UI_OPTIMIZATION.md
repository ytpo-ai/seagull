# Requirement: REQ-0137_MODEL_PAGE_UI_OPTIMIZATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0137 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_UI_OPTIMIZATION_PLAN](../plan/MODEL_CHANNEL_UI_OPTIMIZATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-25 |
| 最后更新 | 2026-11-25 |

## 2. 需求描述

### 2.1 背景

模型管理页（`/models`）筛选区存在三个问题：

1. `SearchableSelect` 下拉 `Combobox.Options` 层级为 `z-20`，且筛选行/搜索框带 `fadeIn` 的 `transform` 动画（`both` 填充态残留 `translateY(0)`）产生新层叠上下文，导致后续 DOM（搜索框、价格图例、卡片）盖住下拉列表项。
2. 搜索框位于筛选区之后、宽度 `max-w-xl` 过宽。
3. `渠道` 筛选宽 `w-52` 过窄，官方/第三方渠道名 + 数量 + secondary 无法完整展示。

此外，模型卡片右上角的「提供商」徽标与卡片下方「外部渠道」字段重复。

### 2.2 目标

1. 搜索框前置且变窄（约 `w-56`），`渠道` 筛选加宽（`w-52 → w-64`）。
2. 修复下拉被覆盖：移除筛选行/搜索框的 `transform` 动画，`SearchableSelect` 下拉层级 `z-20 → z-50`。
3. 移除卡片右上角「提供商」徽标（卡片内「外部渠道」字段保留）。

### 2.3 验收条件

- [ ] 搜索框位于筛选区最前，宽度明显变窄，`渠道` 筛选变宽后列表项（label + secondary + count）完整可读
- [ ] 打开任一筛选下拉时，列表项不被后续搜索框/图例/卡片覆盖
- [ ] 模型卡片不再出现右上角提供商徽标，仅保留卡片内「外部渠道」字段
- [ ] 卡片视图 / 表格视图均正常，无类型错误

## 3. 技术方案摘要

- 前端 `components/ui/SearchableSelect.tsx`：`Combobox.Options` 层级 `z-20 → z-50`
- 前端 `pages/Models.tsx`：
  - 筛选区合并为单行 `flex flex-wrap`，顺序：搜索框 → 接入开关 → 模型系列 → 内部渠道 → 渠道
  - 移除筛选行与搜索框的 `animate-[fadeIn…]`（含 transform），避免层叠上下文
  - 删除卡片 Header 中 `<span>` 提供商徽标（`providerDisplayName` 在卡片内不再使用，表格列仍保留）

### 影响范围

- **后端**：无
- **前端**：`components/ui/SearchableSelect.tsx`、`pages/Models.tsx`
- **数据库**：无
- **API**：无新增

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0137_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- `SearchableSelect` 被渠道页 `ModelMultiSelect` 复用，层级提升对弹窗/抽屉内同样生效（不产生副作用）
- 表格视图的「外部渠道」列继续展示友好名 + 原始 key，无需改动
