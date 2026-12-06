# Development: REQ-0180_MCP_CLIENT_BACKEND

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0180_DEVELOPMENT |
| 关联 Requirement | [REQ-0180_MCP_CLIENT_BACKEND](../requirement/REQ-0180_MCP_CLIENT_BACKEND.md) |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [MCP_TOOL_CLIENT_PLAN](../plan/MCP_TOOL_CLIENT_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-e9bdedcc-6ab9-4766-9f99-a9866857fc92 |
| 开发日期 | 2026-11-29 |
| 状态 | 已完成 |

## 2. 实现摘要

新增 `modules/mcp-client/`：Seagull 作为 **MCP client** 接入外部 MCP server。引入 `@modelcontextprotocol/sdk`，支持 Streamable HTTP / SSE / stdio 三传输；`tools/list` 发现外部工具并以 `mcp.<server>.<tool>` 命名 upsert 进 `agent_tools`；dispatcher 新增 `mcp_client` 分支把动态工具执行转发到外部 `tools/call`；鉴权 header 以 AES-256-GCM 密文落库（不回显明文）。提供 server CRUD / test / discover / tools 管理端点。

## 3. 代码改动点

### 后端（app/backend/apps/agents，另含 gateway / package）

| 文件 | 改动说明 |
|------|----------|
| `modules/mcp-client/mcp-client.service.ts` | 核心：三传输连接、CRUD、test/discover、`callToolByServerId`、header 加解密、动态工具 upsert + 下线清理 |
| `modules/mcp-client/mcp-client.controller.ts` | `@Controller('v1/mcp-client')` REST 端点（servers CRUD + test/discover/tools） |
| `modules/mcp-client/mcp-client-tool-handler.service.ts` | 动态工具执行 handler（dispatcher 调用） |
| `modules/mcp-client/mcp-client.module.ts` | 装配（Mongoose McpClientServer + Tool） |
| `schemas/mcp-client-server.schema.ts` | 新增 `mcp_client_servers` 集合（transport/url/command/args/env/headersCiphertext/enabled/status） |
| `schemas/tool.schema.ts` | `implementation.type` 扩展 `mcp_client` |
| `modules/tools/tool-identity.util.ts` | `parseToolIdentity` 识别 `mcp` provider |
| `modules/tools/tool-execution-dispatcher.service.ts` | `executeToolImplementation` 新增 `mcp_client` 分支 + 注入 handler |
| `modules/tools/tool.module.ts` | import `McpClientModule` |
| `app.module.ts` | 注册 `McpClientModule` |
| `apps/gateway/src/gateway-proxy.service.ts` | `resolveTarget` 新增 `/api/v1/mcp-client` → agents |
| `package.json` / `pnpm-lock.yaml` | 引入 `@modelcontextprotocol/sdk@^1.0.0`（实际 1.32.2） |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `mcp_client_servers`（新增集合） | MCP server 配置；`headersCiphertext` 存 AES-256-GCM 密文，`env` 明文仅 stdio 本机场景 |
| `agent_tools`（复用） | 动态工具以 `id=canonicalId=mcp.<server>.<tool>` 写入，`config.mcpServerId/mcpToolName` 绑定回源，`implementation.type=mcp_client` |

## 4. 验证结果

- [x] `tsc --noEmit`（agents + gateway）通过
- [x] `eslint`（改动文件）无告警
- [x] `jest`：`mcp-client.service.spec`（8 例）+ `tool-execution-dispatcher.service.spec`（含新增 mcp_client 分支 1 例）通过
- [x] `pnpm run build:agents` 通过；`@modelcontextprotocol/sdk` CJS `require` 运行时解析验证通过

## 5. 踩坑记录

- **SDK 版本与模块系统**：`@modelcontextprotocol/sdk@1.32.2` 为 `"type": "module"`，但 exports 提供 `require`/`import` 双条件（`dist/cjs` + `dist/esm`），CommonJS/NodeNext 下用 `@modelcontextprotocol/sdk/client/*.js` 子路径导入即可，运行时解析到 `dist/cjs`。
- **pnpm store 沙箱**：安装依赖时 pnpm 全局 store 在 workspace 外不可写，需用 `--store-dir=<workspace>/.pnpm-store/v11` + `CI=true` + `--no-frozen-lockfile` 重装。
- **`callTool` 返回类型**：SDK 返回 content 块含 `image/audio/resource` 等联合类型，`extractText` 需宽松处理（`unknown` + 防御式过滤），否则 TS 报「无公共属性」。
