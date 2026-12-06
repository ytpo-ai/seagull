# Requirement: REQ-0012_AGENTBOT_TEXT_SEARCH

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-008 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [EXCLUSIVE_ASSISTANT_BOT_MANAGEMENT_PLAN](../plan/EXCLUSIVE_ASSISTANT_BOT_MANAGEMENT_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-15 |
| 最后更新 | 2026-11-15 |

## 2. 需求描述

### 2.1 背景

智能体页面文案仍为「Agent」，与产品术语「AgentBot」不一致；列表缺少模糊搜索。

### 2.2 目标

1. 智能体页相关可见文案 `Agent` 统一改为 `AgentBot`（仅 UI 文案，不动代码标识符）。
2. Agent Bot 列表页新增模糊搜索框（按 name/description/capabilities/roleName）。

### 2.3 验收条件

- [ ] 智能体页（列表头、卡片、详情、创建/编辑入口、侧边栏菜单）可见「Agent」文案统一为「AgentBot」。
- [ ] 搜索框输入关键字能即时过滤列表（模糊匹配，大小写不敏感）。

## 3. 技术方案摘要

- 文案：`AgentListHeader.tsx`、`Agents.tsx`、`AgentDetail.tsx`、`components/agents/*`、`components/Layout.tsx` 菜单。
- 搜索：`AgentListHeader` 新增受控输入，`Agents.tsx` 用 `useMemo` 按关键字过滤（客户端），命中 name/description/capabilities/roleName。

### 影响范围

- **后端**：无。
- **前端**：`pages/Agents.tsx`、`components/agents/AgentListHeader.tsx`、`components/agents/AgentCard.tsx`、`components/Layout.tsx`、`pages/AgentDetail.tsx`。
- **数据库**：无。
- **API**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0012_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 仅改 UI 文案，禁止改动 API 字段名、路由、类型标识符。
