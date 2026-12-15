# Requirement: REQ-0236_FRONTEND_ID_UNIFY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0236 |
| 所属 Feature | 跨模块（数据层规范） |
| 所属 Plan | [数据模型独立 id 字段统一](../plan/DATA_MODEL_ID_UNIFICATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | lead（bot B0005 产品技术Leader） |
| Agent Session | —（本次会话未取到 session id） |
| 关联 Commit | `6a32fbc9 docs(plan): 新增 PLAN-0299 数据模型独立 id 字段统一计划` |
| 状态 | draft |
| 创建日期 | 2026-12-15 |
| 最后更新 | 2026-12-15 |

## 2. 需求描述

### 2.1 背景

前端类型定义与多处渲染直接消费 `_id`（`types/index.ts`、`services/*`、`Scheduler` / `PromptRegistry` / `PromptRegistryDetail` / `ApiKeys` 等），与「接口只出 `id`」的约定不一致。

### 2.2 目标

前端所有消费后端响应的标识字段统一用 `id`，移除 `_id` 依赖。

### 2.3 验收条件

- [ ] `app/frontend/src` 下无「消费后端数据」的 `_id` 引用（本地存储 key 如 `assistant_binding_skip_user_id` 除外）。
- [ ] `types/index.ts` 与各 `services/*` 的类型定义移除 `_id`。
- [ ] `npm run lint` + `npm run build`（frontend）通过。

## 3. 技术方案摘要

- 逐文件改动点见 plan 文档 §5.3。
- 自查方法：`grep -rn "_id" app/frontend/src`，消费后端响应的统一改 `id`；`Layout.tsx` 的 `assistant_binding_skip_user_id` 为 localStorage key，保留。

### 影响范围

- **后端**：无。
- **前端**：`types/index.ts` + 7 个 `services/*` + 6 个页面 / 若干组件。
- **数据库**：无。
- **API**：无（依赖 REQ-0235 后端先出 `id`）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0236_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 建议分批：先类型/服务层，再页面渲染层，便于回归定位。
