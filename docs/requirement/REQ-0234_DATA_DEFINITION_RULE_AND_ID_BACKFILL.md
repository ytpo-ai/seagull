# Requirement: REQ-0234_DATA_DEFINITION_RULE_AND_ID_BACKFILL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0234 |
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

seagull 约定每个 Mongoose 集合在默认 `_id` 之外生成独立 `id`（UUID），为平滑迁移到 PG 等关系库做准备。但现有 23 个集合缺少 `id` 字段（18 个完全无、5 个异名 UUID 主键），且缺少成文的「数据定义规范」约束后续开发。

### 2.2 目标

1. 新增 `docs/rules/DATA_DEFINITION.md` 数据定义规范。
2. 为 23 个缺失模型补齐 `id` 字段（schema 层 `default: uuidv4` 自动生成）。
3. 更新 `docs/rules/INDEX.md` 规则索引。

### 2.3 验收条件

- [ ] `docs/rules/DATA_DEFINITION.md` 存在，明确规定「数据模型必须定义独立 `id`」「接口对外只用 `id` 不用 `_id`」。
- [ ] 23 个 schema 均新增 `id: string` 字段（`@Prop({ required: true, unique: true, default: () => uuidv4() })`）。
- [ ] B 类 5 个模型的异名 UUID 主键（messageId/sessionId/eventId/subscriptionId）保留且唯一索引不变。
- [ ] `docs/rules/INDEX.md` 的规则文档索引表新增 `DATA_DEFINITION.md` 条目。
- [ ] `npm run typecheck` + `npm run lint`（backend）通过；相关 schema 单测不降级。

## 3. 技术方案摘要

- 规范文档内容要点：id 字段约定（类型 / 生成方式 / 唯一性）、接口 id 化约定、`_id` 仅内部使用、迁移目标（PG 主键）。
- schema 补 id：统一模式 `import { v4 as uuidv4 } from 'uuid'` + `@Prop({ required: true, unique: true, default: () => uuidv4() }) id: string;`。
- 23 个模型清单与逐文件改动点见 plan 文档 §5.1。

### 影响范围

- **后端**：23 个 schema（shared 6 + channel 4 + agents 13）。
- **前端**：无。
- **数据库**：23 个集合新增 `id` 字段（无迁移）。
- **API**：无（本 req 仅数据层，接口 id 化在 REQ-0235）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0234_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- `@Schema({ _id: false })` 子文档（MeetingMessage / ConnectorClientToolRow / PromptTemplateSource 等）非独立集合，不在本次范围。
- 单例/键值集合（system_bootstrap / system_settings / model_provider_whitelist）同样补 `id`（一致性优先）。
