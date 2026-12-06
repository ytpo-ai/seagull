# Requirement: REQ-0200_BOT_LIST_CARD_REFACTOR

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0200 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_BOT_MGMT_OPTIMIZATION_PLAN](../plan/AGENT_BOT_MGMT_OPTIMIZATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-449806c2-3f34-4964-b688-1b4db3ff8cac |
| 状态 | in-progress |
| 创建日期 | 2026-12-01 |
| 最后更新 | 2026-12-01 |

## 2. 需求描述

### 2.1 背景

列表页无刷新入口，编辑后（如修改 Bot 项目）列表不主动刷新，仍显示旧值；卡片上「开始聊天」「分配/认领」并排按钮信息密度高，模型 / 工具 / 技能标签混杂在一行，缺少「主人（认领人）」展示。

### 2.2 目标

1. 列表页新增「刷新」按钮，手动刷新列表。
2. 编辑 / 创建 / 删除成功后列表主动刷新。
3. 卡片「分配 / 认领」按钮折叠进 footer `…` 菜单；默认仅保留聊天按钮，且聊天按钮简化为单个图标，置于 footer `…` 前。
4. footer 在「项目」后展示 Bot「主人」（认领该 Bot 的员工名，未认领显示「未认领」）。
5. 模型标签单独一行展示「模型名 + 模型渠道」；工具 + 技能标签独立一行；专属助理被设为岗位/全局模版时展示「岗位/全局」标签。

### 2.3 验收条件

- [ ] 列表页有刷新按钮，点击后重新拉取列表。
- [ ] 编辑/创建/删除任一成功后，列表自动刷新（无需手动刷新即可看到最新项目等字段）。
- [ ] 卡片仅保留聊天图标按钮（footer `…` 前）；分配/认领/释放认领入口在 `…` 菜单内。
- [ ] footer 顺序：项目 → 主人 → 聊天图标 → `…` 菜单。
- [ ] 模型标签单行展示「模型名 + 模型渠道」；工具/技能标签单行；专属助理岗位/全局模版标签正确展示。

## 3. 技术方案摘要

- `AgentListHeader` 增加刷新按钮（调用 `refetchAgents`）。
- `useAgentListData` mutation onSuccess 后同时 `refetchAgents`（或 `invalidateQueries('agents')` + 主动 refetch）。
- `Agents.tsx`：构建 claim owner 名映射（`claimByAgentId` → 员工名）；传入 `AgentCard`；删除确认弹框按 `seed` 分支（见 REQ-0199）。
- `AgentCard`：移除并排按钮区；`…` 菜单新增「分配/认领/释放认领」；聊天按钮图标化并移入 footer；模型/工具/技能标签分行；专属助理 `assistantTemplateScope` 展示「岗位/全局」。
- `types.ts`：`AgentCardProps` 增 `ownerName`、`channelName` 等字段。

### 影响范围

- **前端**：`Agents.tsx`、`AgentCard.tsx`、`AgentListHeader.tsx`、`components/agents/{types,hooks/useAgentListData}.ts`。
- **后端**：无（复用已有 claim / provider 接口）。
- **数据库**：无。
- **API**：无新增（复用 `/connectors/claims/all`、`/providers/active`）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0200_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 「主人」= 认领（claim）该 Bot 的员工；无认领时展示「未认领」。
- 模型渠道 = 渠道管理 Provider 名称，未绑定回退模型外部 `provider`。
