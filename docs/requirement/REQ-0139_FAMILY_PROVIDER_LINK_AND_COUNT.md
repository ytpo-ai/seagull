# Requirement: REQ-0139_FAMILY_PROVIDER_LINK_AND_COUNT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0139 |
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

1. 模型定义（`ModelMultiSelect`）中「模型系列」与「模型渠道」两个筛选互相独立，用户需先手动收窄两个维度，无法「先选系列、渠道随之过滤」。
2. 渠道页统计卡片「已接入模型」= 各渠道 `supportedModels` 长度求和（跨渠道重复、可能含失效 id），与模型页「共 N 个模型」（`GET /model-management/search?accessed=true` 去重 total）口径不一致。

### 2.2 目标

1. 模型定义步骤「模型系列 → 模型渠道」联动：先选模型系列，模型渠道下拉按该系列过滤（含该系列模型的渠道）。
2. 「已接入模型」计数与模型页对齐：改用同一去重数据源（`search({ accessed:true })` 的 `total`）。

### 2.3 验收条件

- [ ] `ModelMultiSelect` 选择模型系列后，模型渠道下拉仅显示含该系列模型的渠道；切回「全部系列」恢复全量渠道
- [ ] 联动逻辑在创建向导第 3 步与编辑抽屉「支持模型」Tab 均生效
- [ ] 渠道页「已接入模型」数值与模型页默认「共 N 个模型」一致

## 3. 技术方案摘要

- 后端 `model-management.controller.ts` / `model-management.service.ts`：`listProviders` 增可选 `family`，命中则聚合前先 `$match { family }`，返回该系列的渠道清单（含 count）
- 前端 `services/modelService.ts`：`getModelProviders(family?)` 传 `family`
- 前端 `pages/Providers.tsx`：
  - `ModelMultiSelect` 的渠道下拉按 `familyFilter` 请求 `getModelProviders(familyFilter === 'all' ? undefined : familyFilter)`
  - 渠道页「已接入模型」改为 `useQuery('accessed-model-count', () => modelService.searchModels({ accessed:true, page:1, pageSize:1 }).then(r => r.total))`

### 影响范围

- **后端**：`apps/agents/src/modules/models/model-management.controller.ts`、`model-management.service.ts`
- **前端**：`services/modelService.ts`、`pages/Providers.tsx`
- **数据库**：无集合变更
- **API**：`GET /api/model-management/providers` 增可选 `family`（向后兼容）

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0139_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 联动为单向（系列 → 渠道），不做反向联动
- `accessed` 计数复用模型页同一查询，天然一致，无需新增统计端点
