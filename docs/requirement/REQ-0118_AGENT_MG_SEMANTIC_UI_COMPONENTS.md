# Requirement: REQ-0118_AGENT_MG_SEMANTIC_UI_COMPONENTS

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0118 |
| 所属 Feature | [Agent BOT Management（Agent BOT 管理）](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_MG_UI_COMPLIANCE_PLAN](../plan/AGENT_MG_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-review |
| 创建日期 | 2026-11-22 |
| 最后更新 | 2026-11-22 |

## 2. 需求描述

### 2.1 背景

AgentBot 管理前端大量硬编码 Tailwind 色值（`text-green-800`、`bg-amber-100` 等），未复用 `components/ui/*` 统一组件，图标间距用 `mr-*/ml-*`，标题字号不符规范，存在 `agentStore.ts` 死代码。

### 2.2 目标

1. 硬编码色值 → 语义 token（`bg-success/warning/destructive`、`text-muted-foreground` 等）。
2. 复用 `ui/Button/Input/Select/Textarea/Badge/ConfirmDialog/Sheet`。
3. 图标间距 `mr-*/ml-*` → `gap`。
4. 列表标题 `text-2xl` → `text-xl`。
5. 清理 `agentStore.ts` 死代码。

### 2.3 验收条件

- [ ] AgentBot 管理相关文件无硬编码色值（浅色值），暗色主题可用。
- [ ] 表单/按钮/选择/文本域复用 `ui/*`。
- [ ] 图标与文字间距用 `gap`。
- [ ] 列表标题 `text-xl font-semibold`。
- [ ] `agentStore.ts` 未被引用后清理。

## 3. 技术方案摘要

跨文件一致性改造，独立成批避免 B1~B3 反复返工。语义色依赖项目既有 token（`bg-success`/`bg-warning`/`bg-destructive`/`text-muted-foreground`，见 `ui/Badge.tsx`、`ui/ConfirmDialog.tsx`）。

### 影响范围

- **后端**：无。
- **前端**：`components/agents/*`、`pages/Agents.tsx`、`stores/agentStore.ts`。
- **数据库**：无。
- **API**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0118_DEVELOPMENT.md) | 已创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|

## 5. 备注

无。
