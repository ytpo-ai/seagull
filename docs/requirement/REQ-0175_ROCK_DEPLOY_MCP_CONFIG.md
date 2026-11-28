# Requirement: REQ-0175_ROCK_DEPLOY_MCP_CONFIG

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0175 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [SEAGULL_MCP_SERVER_PLAN](../plan/SEAGULL_MCP_SERVER_PLAN.md) |
| 需求管理 ID |  |
| Agent Name | dsh |
| Agent Session | session-46ff1bda-03f9-4bcc-b209-eee470402b77 |
| 状态 | in-progress |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-11-29 |

## 2. 需求描述

### 2.1 背景

`deployMcp=true` 时，Rock 部署 skill 需要 bot key（`sk-agent-*`）+ MCP 端点 URL 才能写三端 MCP 配置，但 Rock 本地不持有 bot key；部署清单 `LlmProxyChecklist` 只有 relay key（connector key），没有 bot key。

### 2.2 目标

补齐部署写 MCP 配置所需的 bot key 供应与注入链路：connector 鉴权端点「有则取、无则签」bot key，Rock 在 `deployMcp=true` 时拉取并注入 `deployPrompt` 清单，`rock-config-*` skill 识别开关写三端 MCP 配置。

### 2.3 验收条件

- [ ] 新增 `POST /v1/bots/:agentBotId/mcp-key`（connector key 鉴权 + `listEmployeeBotIds` ownership 校验），返回 `{ agentBotId, keyId, apiKey }`；越权 403。
- [ ] Rock `deployMcp=true` 时拉取 bot key 并注入 `deployPrompt` 清单（含 `mcpUrl` + `mcpApiKey`）；`false` 时不拉取、清单不含 MCP 字段。
- [ ] `rock-config-{dsh,opencode,codex}.md` 识别 `deployMcp`：true 写三端 MCP server 配置（bot key 作鉴权）、false 跳过（只写 LLM provider）。
- [ ] Rock `pnpm run typecheck` 通过；单测覆盖 ownership 拒绝与「有则取、无则签」。

## 3. 技术方案摘要

详见 [技术设计](../technical/SEAGULL_MCP_SERVER_CONTRACT.MD)。

### 影响范围

- **后端（主仓库）**：`apps/agents` 新增 mcp-key 端点（connector 鉴权）。
- **后端（Rock 仓库）**：`rock-bot-manager`（`deployBot`/`launchDeploy`/`deployPrompt`/`ResolvedDeployBot` 增加 `mcp`）。
- **前端**：无（部署弹窗已就绪）。
- **数据库**：无新增（复用 `agent_api_keys`）。
- **文档**：`docs/skill/rock-config-{dsh,opencode,codex}.md`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0175_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- bot key 明文进入 deploy prompt 与 opencode/codex 配置，与现有 relay key 一致但新增敏感面；`mcp-key` 端点 ownership 校验是安全红线。
- `mcpUrl` 由 Rock 用 `record.baseUrl + '/v1/mcp'` 构造。
