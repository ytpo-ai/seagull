# Development: REQ-0203_BOT_CARD_CLONE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0203 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_BOT_MGMT_OPTIMIZATION_PLAN](../plan/AGENT_BOT_MGMT_OPTIMIZATION_PLAN.md) |
| Agent Name | opencode |
| Agent Session | ses_db4a5fa45ffeTJDseQjw1PYuh9 |
| 创建日期 | 2026-12-06 |

## 2. 实现摘要

在 Bot 管理列表卡片「⋯」菜单中新增「克隆」操作，点击后以当前 Bot 配置创建新 Bot。

### 2.1 代码改动点

| 文件 | 改动 |
|------|------|
| `app/frontend/src/components/agents/types.ts` | `AgentCardProps` 新增 `onClone: () => void`。 |
| `app/frontend/src/components/agents/AgentCard.tsx` | 引入 `DocumentDuplicateIcon`；解构 `onClone`；「⋯」菜单「编辑」项上方新增「克隆」菜单项。 |
| `app/frontend/src/pages/Agents.tsx` | 新增 `handleClone(agent)`：构造克隆 payload（名称加「副本」后缀，复制配置字段、丢弃身份/运行时字段），复用 `createAgentMutation` 提交；卡片传入 `onClone={() => handleClone(agent)}`。 |

### 2.2 克隆 payload 字段

- 复制：`name`（+「副本」）、`roleId`、`tier`、`model`、`capabilities`、`systemPrompt`、`promptTemplateRef`、`config`、`tools`、`skills`、`defaultActiveSkillIds`、`permissions`、`personality`、`learningAbility`、`apiKeyId`、`projectId`。
- 丢弃：`id`、`seed`、`lifecycleStatus`、`position`、`projectRole`、`assistantTemplateScope/Position`、`salary`、`performanceScore`、`createdAt/updatedAt`。
- 覆盖：`isActive = true`。

## 3. 验证

- [x] 前端 `npm run build`（`tsc && vite build`）通过，无类型错误。

## 4. 备注

- 复用现有 `POST /agents`，无后端改动；`createAgentMutation` 成功后经 `refreshAgents` 自动刷新列表。
