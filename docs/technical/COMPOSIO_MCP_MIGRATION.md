# Composio 迁移到 MCP 网关指南（COMPOSIO_MCP_MIGRATION）

> 关联：`docs/plan/MCP_TOOL_CLIENT_PLAN.md`（PLAN-0279）· `docs/requirement/REQ-0182_COMPOSIO_MCP_MIGRATION.md`
> 决策（2026-11-29）：slack/gmail/serp 迁到 **Composio MCP 网关**，复用现有 Composio 项目 key 与 connected accounts。

## 1. 目标

把硬编码在 `composio.service.ts` + handler 里的三个外部工具（slack/gmail/serp）迁到 MCP 配置，最终移除 composio 代码接入，实现「扩展外部工具无需改代码」。

## 2. Composio MCP 网关事实（2025-11 口径）

- **托管 MCP 端点**：Composio 提供托管 MCP server，URL 由 Composio 后台或 API **生成**，**不要手拼 URL**（官方明确「Don't construct the MCP URL from a server ID」）。
- 生成入口：`POST https://backend.composio.dev/api/v3.1/mcp/servers/generate`（`mcp_server_id` + 可选 `managed_auth_by_composio`），返回 `session.mcp.url`。
- **鉴权 header**：`x-api-key: <COMPOSIO_API_KEY>`（项目 `ak_*` key，与现有 `COMPOSIO_API_KEY` 同源）。
- 消费者连接（`ck_*` key）走 `https://connect.composio.dev/mcp` + `x-consumer-api-key`；本项目使用项目 key 场景，走生成 URL + `x-api-key`。

## 3. 迁移步骤（并行 → 切换 → 下线）

### 3.1 并行期：配置 Composio MCP server

1. 在 Composio 后台/API 生成覆盖 `slack` / `gmail` / `serpapi` 工具集的 MCP URL。
2. Seagull 管理台 → 工具管理页 →「MCP 工具」Tab →「添加 Server」：
   - 传输方式：`Streamable HTTP`
   - URL：生成的 Composio MCP URL
   - x-api-key：`COMPOSIO_API_KEY`
3. 「测试连接」确认 `ok`；「刷新工具」发现 `mcp.composio.*` 动态工具（如 `slack_send_message` / `gmail_send_email` / `serpapi_search`）。

### 3.2 切换期：绑定 agent 并验证等价

4. 在工具预览抽屉把 `mcp.composio.*` 绑定到目标 agent（`agent.tools`）。
5. 与旧内置工具并行验证等价：
   - 旧 `composio.communication.slack.send` ↔ 新 `mcp.composio.slack_send_message`
   - 旧 `composio.communication.gmail.send` ↔ 新 `mcp.composio.gmail_send_email`
   - 旧 `composio.data-gathering.web.search`（SERP）↔ 新 `mcp.composio.serpapi_search`
   - 关注 Exa 主搜 + SERP 兜底的既有行为保留。
6. 验证通过后，把 `agent.tools` 绑定切换到 `mcp.composio.*`。

### 3.3 下线期：移除 composio 代码接入

待切换验证通过后执行，清单见 §4。

## 4. 下线清理清单

> **进度（2026-11-29）**：✅ 数据 + seed 已移除（工具定义/角色绑定/seed purge/迁移脚本 toolkit 清理）；⏳ composio 代码下线暂缓（composio.service.ts + handlers + dispatcher + module + 依赖 + 配置），待运维生成 Composio MCP URL 并验证等价后执行。
> 以下为全量 grep `composio`/`COMPOSIO` 后的完整引用面，删除时逐项核对。

| 清理项 | 位置 / 说明 |
|--------|------|
| `ComposioService` + `@composio/core` | `app/backend/apps/agents/src/modules/tools/composio.service.ts`（整文件删） |
| slack/gmail 分支 | `builtin/communication-tool-handler.service.ts`（`sendSlackMessage` / `sendGmail` + `ComposioService` 注入） |
| SERP 分支 | `builtin/web-tool-handler.service.ts`（`performWebSearchSerp` / `searchWebWithDefaultProvider` 的 SERP 兜底 + `ComposioService` 注入） |
| dispatcher case | `tool-execution-dispatcher.service.ts`（`TOOL_ID__SLACK_SEND_MESSAGE` / `TOOL_ID__GMAIL_SEND_EMAIL` / `TOOL_ID__WEB_SEARCH_SERP` 三个 case） |
| 工具常量 | `builtin-tool-definitions.ts`（`TOOL_ID__SLACK_SEND_MESSAGE` / `TOOL_ID__GMAIL_SEND_EMAIL` / `TOOL_ID__WEB_SEARCH_SERP`） |
| 工具目录 | `builtin-tool-catalog.ts`（3 个 composio 内置工具条目 + `BUILTIN_TOOLS` 引用） |
| 模块装配 | `tool.module.ts`（`ComposioService` provider/export，`CommunicationToolHandler` 若不再使用） |
| identity 解析 | `tool-identity.util.ts`（`parseToolIdentity` 的 `parts[0] === 'composio'` 分支、`inferToolkitAuthStrategy` 的 composio 分支可简化为仅 `builtin`/`mcp`） |
| seed 脚本 | `scripts/seed/builtin-tool-seed.ts`（`provider === 'composio'` 解析，约 227/268 行）；`scripts/seed/role.ts`（约 61-65 行 3 个 composio 工具绑定） |
| 配置 | `COMPOSIO_API_KEY` / `COMPOSIO_USER_ID`（`.env`、`.env.example`，及 `config/` 中引用） |
| 依赖 | `package.json` 移除 `@composio/core`（确认无其它引用后） |

## 5. 边界

- 本迁移**不负责**：生成 Composio MCP URL / 管理 Composio 侧 connected accounts（OAuth 授权仍在 Composio 后台）；这些是运维配置动作。
- 迁移完成前保持「并行」：MCP 配置与 composio 代码并存，避免能力中断。
- 迁移完成后删除本指南所描述的 composio 代码；`docs/feature/AGENT_TOOL.md` 中的 composio 工具描述同步移除。
