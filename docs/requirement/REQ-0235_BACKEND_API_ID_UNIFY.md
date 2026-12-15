# Requirement: REQ-0235_BACKEND_API_ID_UNIFY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0235 |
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

后端多处用 `doc._id.toString()` 作为对外 `id` 返回（Project / Provider / ApiKey / ChannelConfig / AgentApiKey 等），部分接口直接透出 `_id`。补齐 `id` 字段后，对外序列化应统一走 `id`。

### 2.2 目标

API 响应 / DTO 序列化层统一使用 `id`，不再对外暴露 `_id`；MongoDB 内部查询与聚合（`findOne({ _id })`、`$group: { _id }` 等）保持不变。

### 2.3 验收条件

- [ ] 对外 API 响应不再出现 `_id` 字段（抽查 gateway/agents/channel 关键列表与详情接口）。
- [ ] `projects.service.ts` / `api-key.service.ts` / `providers.service.ts` / `channel-config.service.ts` / `channel-user-mapping.service.ts` / `agent-api-key.service.ts` 等序列化点改为 `id`。
- [ ] 内部 `$group: { _id: ... }` 聚合与 `findOne({ _id })` 内部查询保持不动（不误改）。
- [ ] `npm run typecheck` + `npm run lint` 通过；相关 service 单测不降级。

## 3. 技术方案摘要

- 范围限定：仅「对外序列化」。以 `grep -rn "\._id\.toString()\|select({ _id: 1" app/backend/src app/backend/apps --include='*.ts'` 自查，逐处判断。
- 逐文件改动点见 plan 文档 §5.2。
- 前置依赖：REQ-0234（模型先有 `id` 字段）。

### 影响范围

- **后端**：约 10 个 service 序列化点（shared + channel + agents）。
- **前端**：无（前端替换在 REQ-0236）。
- **数据库**：无。
- **API**：对外响应 `_id` → `id`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0235_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- `agent-api-key.service.ts` 的 `keyId: doc._id.toString()` 在 AgentApiKey 补 `id` 后改 `doc.id`；若对外契约仍叫 `keyId`，值取自 `doc.id`，不改字段名。
