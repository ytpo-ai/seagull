# Plan: Seagull MCP Server（对外 MCP 端点 + Rock 部署写 MCP 配置）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0277 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 需求管理 ID |  |
| 所属项目 |  |
| Agent Name | dsh |
| Agent Session | session-46ff1bda-03f9-4bcc-b209-eee470402b77 |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-29 |

## 2. 背景

REQ-0171（Rock 部署弹窗，不主动部署 MCP）只完成了一半：部署弹窗已能询问「是否同时部署该 bot 的 MCP 工具」并把 `deployMcp` 透传到部署 skill，但 `deployMcp=true` 时专属助理**不知道怎么写外部工具的 MCP 配置**——`rock-config-*` skill 只有「写 LLM provider」步骤，Seagull 后端也没有真正的 MCP server 端点。

本 plan 补齐「MCP 配置写入能力」：对外提供标准 MCP 端点（复用现有工具执行链路 + bot key 鉴权），并在 `deployMcp=true` 时把 bot key + MCP 端点 URL 注入部署清单，由 skill 写进 dsh/opencode/codex 三端配置。

## 3. 目标

1. Seagull 提供对外 MCP 端点 `POST /api/v1/mcp`（Streamable HTTP / JSON-RPC 2.0），**bot key（`sk-agent-*`）与 project key（`sk-proj-*`）双凭证**鉴权，支持 `initialize` / `tools/list` / `tools/call`。
2. `tools/list` 返回该 agent 已分配工具（`agent.tools ∪ AUTH_FREE_TOOL_IDS`）的 `inputSchema`；`tools/call` 委托 `ToolExecutionService.executeTool`（`authMode: agent-api-key`）。
3. 提供 connector 鉴权的 bot key 供应端点 `POST /v1/bots/:agentBotId/mcp-key`（有则取、无则签），供 Rock 在 `deployMcp=true` 时拉取并注入部署清单。
4. 更新 `rock-config-{dsh,opencode,codex}.md`：识别 `deployMcp` 开关，true 时写三端 MCP server 配置（bot key 作鉴权）、false 时跳过（只写 LLM provider）。

## 4. 执行步骤

1. [ ] 落盘 MCP 契约技术设计文档（`docs/technical/SEAGULL_MCP_SERVER_CONTRACT.MD`），契约审批后实施
2. [ ] 实现 agents 服务 MCP server（`modules/mcp/`：McpController + McpService + module + 单测）
3. [ ] 新增 connector 鉴权 bot key 供应端点 `POST /v1/bots/:agentBotId/mcp-key` + 单测
4. [ ] Rock 部署流接入：`deployMcp=true` 时拉取 bot key 并注入 `deployPrompt` 清单
5. [ ] 更新 `rock-config-{dsh,opencode,codex}.md` skill（识别 `deployMcp` 写三端 MCP 配置）
6. [ ] 验证（typecheck / lint / 单测）+ 文档更新（feature 追溯、API 文档、daily log）

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0174 | Seagull MCP Server（`/api/v1/mcp` 端点 + tools/list + tools/call） | [链接](../requirement/REQ-0174_SEAGULL_MCP_SERVER.md) | draft |
| REQ-0175 | Rock 部署写 MCP 配置（bot key 供应 + 拉取注入 + skill 更新） | [链接](../requirement/REQ-0175_ROCK_DEPLOY_MCP_CONFIG.md) | draft |

## 6. 关键影响点

- **后端**：`apps/agents`（新增 `modules/mcp/`；`modules/connectors` 新增 mcp-key 端点）。
- **前端**：无（部署弹窗已就绪）。
- **数据库**：无新增集合（复用 `agent_api_keys`）。
- **API**：新增 `POST /api/v1/mcp`、`POST /v1/bots/:agentBotId/mcp-key`。
- **文档**：`docs/technical/SEAGULL_MCP_SERVER_CONTRACT.MD`、`docs/skill/rock-config-*.md`、`docs/feature/CONNECTOR.md` 追溯表。

## 7. 风险与依赖

1. **安全**：`mcp-key` 端点必须严格 connector key + ownership 校验，防越权签发他人 bot 的 key；bot key 明文会进入 deploy prompt 与 opencode/codex 配置。
2. **三端配置格式**：opencode / codex 的 MCP 字段名需用真实客户端校验一次再固化（dsh 已确认 `@deepseek-ai/dsh-mcp-client` 格式）。
3. **`/api/v1/mcp` 网关超时**：网关 `resolveTimeoutMs` 对 `/api/v1/mcp` 默认 30s，`tools/call` 长耗时需后续按需放宽（本版纯 JSON 响应起步）。
4. 依赖已完成：REQ-0167（`sk-agent-*` 网关透传）、REQ-0168（`resolveAgentByKey` 鉴权链）、REQ-0166（`getRuntimeKeyPlaintext`）。

## 8. 备注

- 契约详见 [SEAGULL_MCP_SERVER_CONTRACT](../technical/SEAGULL_MCP_SERVER_CONTRACT.MD)。
- 内部 runtime 的「MCP 接入产品设计」（UI 配置、按 agent preset 挂载）仍为独立后续 plan，不在本 plan 内（与 PLAN-0276 备注 8 一致）。
