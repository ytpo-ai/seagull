# Requirement: REQ-0203_BOT_CARD_CLONE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0203 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_BOT_MGMT_OPTIMIZATION_PLAN](../plan/AGENT_BOT_MGMT_OPTIMIZATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | opencode |
| Agent Session | ses_db4a5fa45ffeTJDseQjw1PYuh9 |
| 状态 | done |
| 创建日期 | 2026-12-06 |
| 最后更新 | 2026-12-06 |

## 2. 需求描述

### 2.1 背景

Bot 管理列表页（`/agents`）卡片右下角的「⋯」更多操作菜单（折叠按钮）已有认领/释放、停用/启用、编辑、模版、删除，但缺少「基于现有 Bot 配置快速派生新 Bot」的能力。当需要创建一个与现有 Bot 配置相近的新 Bot 时，只能从头走三步创建向导手动填写，效率低且易漏配。

### 2.2 目标

在卡片「⋯」菜单中新增「克隆」操作：点击后以当前 Bot 的配置创建一个新的 Bot（名称自动加「副本」后缀），成功后刷新列表并 toast 提示。

### 2.3 验收条件

- [ ] 卡片「⋯」菜单出现「克隆」菜单项（位于「编辑」上方）。
- [ ] 点击「克隆」后，用该 Bot 的配置创建新 Bot，名称 = `{原名称} 副本`。
- [ ] 新 Bot 复制：角色 / 层级 / 模型 / 能力集 / 系统提示 / 工具 / 技能（含默认激活）/ 权限 / 项目 / API Key / 人格 / 学习能力 / config。
- [ ] 新 Bot 丢弃身份与运行时字段：`id`、`seed`、`lifecycleStatus`、`position`、`projectRole`、`assistantTemplateScope/Position`、`salary`、`performanceScore`、`createdAt/updatedAt`；`isActive` 置为 `true`。
- [ ] 成功后列表自动刷新，并 toast 提示「已克隆「X」为「X 副本」」；失败 toast 提示错误。

## 3. 技术方案摘要

- `AgentCard`：`⋯` 菜单新增「克隆」菜单项（`DocumentDuplicateIcon`），回调 `onClone`。
- `Agents.tsx`：新增 `handleClone(agent)` 构造克隆 payload，复用 `createAgentMutation`（`useAgentListData` 已提供）提交，成功后由 `refreshAgents` 自动刷新列表。
- 复用后端既有 `POST /agents`，无新增接口。

### 影响范围

- **后端**：无。
- **前端**：`pages/Agents.tsx`、`components/agents/AgentCard.tsx`、`components/agents/types.ts`。
- **数据库**：无。
- **API**：无新增。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0203_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 后端 `createAgent` 无 name 唯一约束，克隆名「{name} 副本」不会冲突。
- 后端 `createAgent` 会为任务执行 bot 自动绑定任务回执 skill（`rock-task-receipt`），克隆沿用该行为。
