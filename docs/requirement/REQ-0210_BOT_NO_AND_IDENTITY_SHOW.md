# Requirement: REQ-0210_BOT_NO_AND_IDENTITY_SHOW

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0210 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_BOT_IDENTITY_STABILIZATION](../plan/AGENT_BOT_IDENTITY_STABILIZATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-12-08 |
| 最后更新 | 2026-12-08 |

## 2. 需求描述

### 2.1 背景

执行器 agent 无法稳定识别「我是谁」（反复研究），且模型名绑定可变 `name` 导致改名后配置漂移。本需求在 Seagull 侧落地：稳定工号 + 自识别工具 + 身份 skill，见 plan §2。

### 2.2 目标

1. bot 新增稳定工号 `no`（`^[A-Z]\d{4}$`，如 `B0004`），创建/seed 递增分配、唯一索引，与 `name` 解耦。
2. 新增 `builtin.agent.bot.show` MCP 工具，无参返回自身身份。
3. 新增每 bot 身份模板 `seagull-bot-identity`（`deployToExecutor` + `perBotIdentity`），云端部署时按 bot 数据渲染成小写 `bot-{no}` skill（目录/slug 如 `bot-b0004`；标题/描述仍展示 `Bot-B0004`），dsh 里 `/bot-b0004` 激活即用该 bot 身份（与 `seagull-bot-rd-worker` 并存）。
4. claims 认领信息透出 `no`。

### 2.3 验收条件

- [ ] `agent_bots` 新增 `no` 唯一稀疏索引；新建 bot 自动分配 `B0004` 式工号，改名不改变工号
- [ ] seed 团队 bot 落库带稳定工号，重跑 bootstrap 幂等
- [ ] `builtin.agent.bot.show` 在 MCP `tools/list` 可见；`agent-api-key` 模式下无参调用返回自身身份（工号/name/roleCode/projectId/skills/tools）
- [ ] `seagull-bot-identity` 模板 `perBotIdentity`/`deployToExecutor` 均为 true；`/v1/bots/:id/deploy-skills` 返回渲染后的 `bot-{no}`（正文已填该 bot 的 no/name/role/tools/skills/projectId）；部署文件 frontmatter `name`、目录/slug 均为小写 `bot-{no}`（dsh/opencode 命名规则），标题/描述仍展示 `Bot-{no}`
- [ ] claims 端点返回 `no`
- [ ] `manifest.json` version = 9，migration 回填存量 bot 工号幂等

## 3. 技术方案摘要

- 工号：`agent.schema.ts` 加 `no` + 唯一稀疏索引；`agent.service.ts` 提供 `allocateBotNo()`（默认 `B0001` 起、递增、超 `B9999` 进位下一字母）；`team-seed-loader.ts` seed 分配。
- `bot.show`：复用 MCP `agent-api-key` 鉴权上下文里的 `auth.agentId`，加载 agent + role 返回身份；加入 `AUTH_FREE_TOOL_IDS`。
- 每 bot 身份 skill：seed 存带占位符的模板，`listDeploySkillsForBot` 按 bot 数据渲染成 `Bot-{no}`（身份 + 工具/技能 + 场景路由 + 自更新），`deployToExecutor` 让其部署到执行器；与 `seagull-bot-rd-worker` 并存。

详见 [plan §5.2](../plan/AGENT_BOT_IDENTITY_STABILIZATION_PLAN.md)。

### 影响范围

- **后端**：agent schema/服务、seat-claim、MCP 工具（definitions/handler/catalog/AUTH_FREE）
- **前端**：无（本轮不展示工号）
- **数据库**：`agent_bots` 加 `no` 字段 + 唯一稀疏索引；manifest 8→9
- **API**：claims 响应加 `no`；MCP 增 `builtin.agent.bot.show`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0210_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖：MCP 端点鉴权（REQ-0174）已上线；`agent-api-key` 模式可直接取 `auth.agentId`。
- 与 REQ-0211（Rock 端）同批发布，避免「工号已生成但模型名仍用 name」中间态。
