# Development: REQ-0175_ROCK_DEPLOY_MCP_CONFIG

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0175_DEVELOPMENT |
| 关联 Requirement | [REQ-0175_ROCK_DEPLOY_MCP_CONFIG](../requirement/REQ-0175_ROCK_DEPLOY_MCP_CONFIG.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [SEAGULL_MCP_SERVER_PLAN](../plan/SEAGULL_MCP_SERVER_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-46ff1bda-03f9-4bcc-b209-eee470402b77 |
| 开发日期 | 2026-11-29 |
| 状态 | 已完成 |

## 2. 实现摘要

补齐 `deployMcp=true` 时写外部工具 MCP 配置所需的 bot key 供应与注入链路：connector 鉴权端点 `POST /v1/bots/:agentBotId/mcp-key`「有则取、无则签」bot key；Rock `rock-bot-manager` 在 `deployMcp=true` 时拉取并注入 `deployPrompt` 清单（`mcp: { mcpUrl, mcpApiKey }`）；`rock-config-{dsh,opencode,codex}.md` 识别开关，true 写三端 MCP server 配置、false 跳过。

## 3. 代码改动点

### 后端（主仓库 app/backend/apps/agents）

| 文件 | 改动说明 |
|------|----------|
| `modules/mcp/mcp-key.controller.ts` | `POST /v1/bots/:agentBotId/mcp-key`（connector key → `resolveClientByKey`） |
| `modules/mcp/mcp-key.service.ts` | `listEmployeeBotIds` ownership 校验 + `getRuntimeKeyPlaintext(agentBotId, 'mcp-deploy')` |
| `modules/agent-api-keys/agent-api-key.service.ts` | `getRuntimeKeyPlaintext` 增加可选 `name` |

### 后端（Rock 仓库 workspace/rock）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-bot-manager/src/index.ts` | `ResolvedDeployBot` 增 `mcp?`；`launchDeploy` 在 `deployMcp=true` 时 `resolveMcpChecklist` 拉 key 并注入；`deployPrompt` 把 `mcp` 并入清单 JSON；`optionalOnboarding` 类型放宽到 `{ baseUrl, key, employeeId }` |

### 文档（docs/skill）

| 文件 | 改动说明 |
|------|----------|
| `rock-config-dsh.md` | §2b 写 `@deepseek-ai/dsh-mcp-client` 行（env 引用 bot key） |
| `rock-config-opencode.md` | §2b 写 `opencode.json` `mcp` 键（remote + headers） |
| `rock-config-codex.md` | §2b 写 `[mcp_servers.<name>]`（url + http_headers） |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 无 |

## 4. 验证结果

- [x] Rock `pnpm run typecheck` 5/5 gates 通过
- [x] 后端 `jest`（mcp-key.service.spec）ownership 拒绝 + 「有则取、无则签」2 用例通过
- 验证说明：`deployMcp=false` 不拉 key、清单不含 `mcp`；`true` 时经 connector 端点取 key 注入。

## 5. 踩坑记录

- mcp-key 端点走全局 `ResponseInterceptor`（`{ code, data }`），Rock 侧读 `body.data.apiKey`（与 `seagull-identity` 读 claims 同源）。
- `mcpUrl` 由 Rock 用 `record.baseUrl + '/api/v1/mcp'` 构造，端点不返回 URL（避免 host 头伪造/公网地址不确定）。
- codex remote MCP 字段以 `http_headers` 为字面主路径，`env_http_headers`/`bearer_token_env_var` 作为 env 替代（未用真实 codex 版本端到端校验）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
