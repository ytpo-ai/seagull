# Requirement: REQ-0214_PROJECT_SLUG_AND_EXECUTOR_NO_KEYS

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0214 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) + [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [AGENT_BOT_IDENTITY_STABILIZATION](../plan/AGENT_BOT_IDENTITY_STABILIZATION_PLAN.md)（enhance） |
| 所属项目 | Seagull（含 `app/data/seed/skills` 部署说明） |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-12-09 |
| 最后更新 | 2026-12-09 |

## 2. 需求描述

### 2.1 背景

REQ-0210/0211 已把「provider key / baseURL / 模型名」的稳定键从可变 `name` 换成工号 `no`，但仍有两处对外暴露 agent 系统内部 id：

1. **项目 id**：每 bot 身份 skill（`seagull-bot-identity` 模板）正文里 `项目：{projectId}` 直接渲染内部项目 id（如 `6b19538fd9beeb914442bb14`），外部执行器拿到的是裸 id。
2. **agentBotId 落在部署配置**：dsh/codex/opencode 三个部署说明里，MCP server 名（`seagull-{agentBotId}`）与 env 键（`ROCK_{agentBotId}_API_KEY` / `ROCK_{agentBotId}_MCP_KEY`）仍用 agentBotId（如 `6b19248bce8d28e391194fb8`），而不是工号 `B0005`。

### 2.2 目标

1. 身份 skill 对外渲染**项目 slug**（如 `seagull`）而不是内部项目 id；`builtin.agent.bot.show` 额外返回 `projectSlug`。
2. 三个执行器部署说明里的 MCP server 名、env 键、baseURL 路径统一改用工号 `no`（`seagull-{no}` / `ROCK_{no}_*` / `/v1/bots/{no}`）；agentBotId 仅保留为「云端端点内部用」（relay 内部解析 no → agentBotId）。

### 2.3 验收条件

- [ ] `seagull-bot-identity` 模板正文用 `{projectSlug}`，不再含 `{projectId}` 占位
- [ ] `BotIdentityData` 增 `projectSlug`，`renderPlaceholders` 支持 `{projectSlug}`
- [ ] `listDeploySkillsForBot` / `showAgentByMcp` 从 `agent.projectId` 解析项目 slug 并传入渲染
- [ ] `bot.show` 身份返回含 `projectSlug`（有项目时）
- [ ] dsh/codex/opencode 三个部署说明的 MCP server 名 / env 键 / baseURL 路径全用工号 `no`
- [ ] `bot-identity.util.spec.ts` 覆盖 `{projectSlug}` 渲染与不泄漏占位符
- [ ] `manifest.json` version 9 → 10（触发 migration 重灌 seed skill 内容）

## 3. 技术方案摘要

- `bot-identity.util.ts`：`BotIdentityData` 增 `projectSlug`；`renderPlaceholders` 增 `{projectSlug}`（空则「（全局，未绑定项目）」）。
- `llm-proxy.service.ts` / `agent-tool-handler.service.ts`：新增私有 `resolveProjectSlug(projectId)`，用 `agentModel.db.collection('projects')` 按 `_id`（ObjectId）查 slug，传入身份渲染。
- `seagull-bot-identity.md`：`项目：{projectId}` → `项目：{projectSlug}`。
- `rock-config-{dsh,codex,opencode}.md`：MCP server 名 / env 键 / baseURL 路径 `agentBotId` → `no`；表格补 `no` 行并注明 `agentBotId` 仅云端内部用。
- `manifest.json`：version 9 → 10。

详见 [plan §9 备注](../plan/AGENT_BOT_IDENTITY_STABILIZATION_PLAN.md)。

### 影响范围

- **后端（Seagull）**：`bot-identity.util.ts`、`llm-proxy.service.ts`、`agent-tool-handler.service.ts`
- **seed 数据**：`seagull-bot-identity.md`、`rock-config-{dsh,codex,opencode}.md`、`manifest.json`
- **测试**：`bot-identity.util.spec.ts`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0214_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 本次只改源码与 seed 数据；运行期 `~/.dsh` 配置（cordis.patch.yml / ecosystem.web.config.cjs / bot-{no} SKILL.md）在下次重部署时按新模板生成。
- `agentBotId` 仍保留在 checklist 与 relay 内部（云端路由 + `/v1/bots/{id}/mcp-key` 端点），仅不落执行器配置。
