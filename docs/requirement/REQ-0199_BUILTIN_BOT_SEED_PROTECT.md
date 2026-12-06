# Requirement: REQ-0199_BUILTIN_BOT_SEED_PROTECT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0199 |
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

seed 过程 base team 下的 4 个内置 Bot（`human-resources-manager` / `human-exclusive-assistant` / `meeting-assistant` / `system-builtin-agent`）是平台默认流程依赖，但当前可被管理员误删，导致系统流程（会议、专属助理、HR 等）失效。

### 2.2 目标

1. 为 seed base team 的 4 个 Bot 增加 `seed: true` 标记。
2. 后端 `DELETE /agents/:id` 对 `seed === true` 的 Bot 拒绝删除，返回「内置 Bot 不可删除」。
3. 前端删除按钮**正常显示**，但确认弹框对该 Bot 提示「内置 Bot 不可删除」，不可执行删除。

### 2.3 验收条件

- [ ] `agent_bots` 中 base team 4 个 Bot 拥有 `seed: true`。
- [ ] `DELETE /agents/:id` 对 seed Bot 返回 400，msg 含「内置 Bot 不可删除」。
- [ ] 列表卡片与详情页的删除按钮仍显示；对 seed Bot 触发删除时弹框提示不可删除，且无法提交删除。
- [ ] 迁移脚本 `scripts/migrate/mark-seed-bots.ts` 幂等回填存量 seed Bot（支持 `--dry-run`）。

## 3. 技术方案摘要

- `agent.schema.ts`：新增 `seed?: boolean` 字段。
- `app/data/seed/teams/base/bot.json`：4 个 bot 增加 `"seed": true`。
- `scripts/bootstrap/team-seed-loader.ts`：`BotSeed` 透传 `seed`，写入 doc。
- `agent.service.ts deleteAgent`：`existingAgent.seed === true` 时抛 `BadRequestException('内置 Bot 不可删除')`。
- 前端 `Agent` 类型补 `seed?: boolean`；删除确认逻辑按 `seed` 区分「不可删除」提示。

### 影响范围

- **后端**：`apps/agents`（schema / service）、`scripts/bootstrap/team-seed-loader.ts`、新增 `scripts/migrate/mark-seed-bots.ts`。
- **前端**：`Agents.tsx`、`AgentDetail.tsx`、`types/index.ts`。
- **数据库**：`agent_bots.seed`。
- **API**：`DELETE /agents/:id`（seed Bot 返回 400）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0199_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 迁移按 base 角色 roleId（`role-<code>`）幂等标记，避免误伤同名用户自建 Bot。
