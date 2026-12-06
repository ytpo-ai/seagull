# Requirement: REQ-0191 渠道管理页支持模型展示统一

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0191 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_ID_WHITELIST_PLAN](../plan/MODEL_CHANNEL_ID_WHITELIST_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-bd149c94-ad6e-47b7-a5bd-a67a10f7f96a |
| 状态 | draft |
| 创建日期 | 2026-11-30 |
| 最后更新 | 2026-11-30 |

## 2. 需求描述

### 2.1 背景

模型 id 已改为 `{外部渠道}/{上游模型名}`，外部渠道信息已内嵌在 id 中。当前渠道管理页（`Providers.tsx`）的 `ModelMultiSelect`（已选/候选列表）和「连通性测试」下拉仍额外展示 `m.provider`，属于冗余信息。

### 2.2 目标

渠道管理页添加/编辑中，支持模型的「已选列表」「筛选候选列表」以及「连通性测试」下拉，统一只显示「模型名 + 模型 id」，不再显示外部渠道。

### 2.3 验收条件

- [ ] `ModelMultiSelect` 已选模型行：显示 `m.name` + `m.id`，移除 `m.provider`。
- [ ] `ModelMultiSelect` 候选列表行：显示 `m.name` + `m.id`，移除 `m.provider`。
- [ ] 「连通性测试」下拉：由 `${m.name} · ${m.provider}` 改为 `${m.name} · ${m.id}`。
- [ ] 搜索结果 placeholder 等文案无需改动（搜索仍支持按名称/id/渠道检索，仅展示去冗余）。

## 3. 技术方案摘要

- 仅改 `app/frontend/src/pages/Providers.tsx` 中 `ModelMultiSelect` 与 `ProviderEditDrawer` 的展示代码。

### 影响范围

- **后端**：无。
- **前端**：`Providers.tsx`。
- **数据库**：无。
- **API**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0191_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 外部渠道信息仍可通过模型 id 前缀读取，不影响筛选/回显能力。
