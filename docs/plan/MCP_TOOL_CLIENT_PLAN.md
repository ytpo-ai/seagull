# Plan: MCP_TOOL_CLIENT_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0279 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | session-e9bdedcc-6ab9-4766-9f99-a9866857fc92 |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-11-29 |

## 2. 背景

当前外部系统（slack / gmail / serp）通过代码硬接入，扩展新外部工具需改代码、发版：

- `composio.service.ts` + `communication-tool-handler.service.ts`（`composio.communication.slack.send` / `composio.communication.gmail.send`）+ `web-tool-handler.service.ts`（`composio.data-gathering.web.search`，Exa 优先、SERP 兜底）。
- 每接入一个新外部系统，都要新增 `ComposioService` 方法 + 对应 handler 分支 + dispatcher case + 工具 seed，链路长、发版重。

期望像 DSH 等 harness 一样，由前端提供 **MCP 工具配置页面**，直接配置外部 MCP server，实现外部系统调用，无需写代码。

**现状（截至 2026-11-29）**：

- **MCP Server 侧已完成**（PLAN-0277 / REQ-0174 done）：`modules/mcp/` 提供 `POST /api/v1/mcp`（Streamable HTTP / JSON-RPC 2.0，bot key + project key 双凭证），把 Seagull 内置工具对外暴露——这是「Seagull 作为 MCP server」。
- **缺失 MCP Client 能力**：Seagull 作为 **MCP client** 连接外部 MCP server、`tools/list` 发现 + `tools/call` 执行其工具的能力尚不存在。
- **命名空间已预留**（PLAN-0278 done）：工具命名收敛为四段式 `{provider}.{namespace}.{toolkit}.{action}` 并删除 `executionChannel`，为动态 MCP 工具的独立命名 `mcp.*` 预留了空间（[TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN](./TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN.md) §8）。
- **技术依赖现状**：后端当前未引入 `@modelcontextprotocol/sdk`（TS 官方 MCP SDK），需在本 Plan 引入作为客户端传输/协议基础。

## 3. 目标

1. **后端 MCP Client 模块**：连接外部 MCP server（Streamable HTTP / SSE / stdio 三传输），`tools/list` 发现 + `tools/call` 执行外部工具。
2. **动态工具接入统一执行链路**：发现的外部工具以 `mcp.<server>.<tool>` 命名注册进现有工具体系，复用 `ToolExecutionService` / `ToolGovernanceService`（鉴权、限流、超时、审计），不新建旁路。
3. **前端 MCP 工具配置 Tab**：在工具管理页 `/tools` 内新增「MCP 工具」Tab（原「工具」Tab 改名「内部工具」），配置 MCP server（URL/命令/鉴权），一键接入/刷新工具，绑定到 agent（`agent.tools` 纳入 `mcp.*`）。
4. **以 MCP 动态工具逐步替代 composio 代码接入**：slack/gmail/serp 迁到 MCP 配置（先并行、后下线），最终移除 `composio.service.ts` 与对应 handler 分支。
5. **命名与治理隔离**：动态 MCP 工具使用独立命名 `mcp.<server>.<tool>`，不混入内置四段式命名体系；server 鉴权凭证（token/header）加密存储，复用现有密钥治理。

## 4. 执行步骤（暂不开发，启动时细化落地）

1. [ ] 落盘 MCP Client 技术设计文档（`docs/technical/MCP_TOOL_CLIENT_DESIGN.md`）：传输层适配、动态工具注册/执行链路、存储模型、鉴权与密钥管理、命名规范，契约审批后实施。
2. [ ] 实现后端 `modules/mcp-client/`（独立于现有 `modules/mcp/` 的 server 侧）：Streamable HTTP / SSE / stdio 三传输 + 连接管理（lazy connect、健康检查、重连）。
3. [ ] 实现动态 MCP 工具存储模型 + 命名（`mcp.<server>.<tool>`）+ 工具发现/缓存 + 注册进工具执行链路（dispatcher 新增 MCP client handler → 外部 `tools/call`）。
4. [ ] 实现 MCP server 配置 CRUD / 工具发现刷新 API（鉴权、超时、错误映射、密钥加密存储）。
5. [ ] 前端「MCP 工具」Tab（工具管理页 `/tools` 内，原「工具」Tab 改名「内部工具」）：server 配置表单（URL/命令/鉴权）+ 工具列表预览 + 启用/绑定 agent。
6. [ ] 迁移 slack/gmail/serp 到 MCP 配置（并行 → 切换 → 下线 composio 代码接入），并移除 `composio.service.ts` 与 `communication-tool-handler` / `web-tool-handler` 中对应分支。
7. [ ] 验证（typecheck / lint / 单测）+ 文档更新（API 文档、guide、feature 追溯、daily log）。

### 4.1 设计要点（启动时落地到 technical 文档）

- **传输层**：优先采用官方 `@modelcontextprotocol/sdk` 的 `Client` + `StreamableHTTPClientTransport` / `SSEClientTransport` / `StdioClientTransport`，避免自研协议栈。stdio 需自管子进程生命周期（spawn、env 注入 secret、退出清理）。
- **动态工具执行链**：dispatcher 新增 `mcp-client` 分支，路由到外部 server 的 `tools/call`，返回结果经 `normalizeToolResult` / `sanitizeToolOutput` 归一化；外部错误映射为工具级失败（不污染内置工具）。
- **工具发现与缓存**：`tools/list` 结果落库缓存（server 级工具清单），支持手动刷新/定时刷新；`tools/registry` 合并内置 + 动态 `mcp.*` 工具视图。
- **命名**：`mcp.<server>.<tool>`；`<server>`/`<tool>` 需归一化到安全字符集（含 `.`/`-` 的碰撞与长度问题，参照 [SEAGULL_MCP_SERVER_CONTRACT](../technical/SEAGULL_MCP_SERVER_CONTRACT.MD) §6.1 的 lossy 归一化 + hash 后缀思路）。
- **鉴权与密钥**：server 鉴权凭证（`Authorization: Bearer` 等）以 AES-256-GCM 加密落库（对齐 REQ-0166 的 `sk-agent-*` 治理），配置接口不回显明文。
- **治理复用**：动态工具执行沿用 `ToolExecutionService.executeTool` → `authorizeToolExecution` + `ToolGovernanceService`（超时/限流/重试/审计）。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0180 | 后端 MCP Client 连接层 + 动态工具发现/注册/执行/存储 | [链接](../requirement/REQ-0180_MCP_CLIENT_BACKEND.md) | done |
| REQ-0181 | 前端 MCP 工具配置页（server 配置 + 工具发现/刷新 + agent 绑定） | [链接](../requirement/REQ-0181_MCP_CLIENT_FRONTEND.md) | done |
| REQ-0182 | composio 迁移下线（slack/gmail/serp → MCP 配置 + 移除代码接入） | [链接](../requirement/REQ-0182_COMPOSIO_MCP_MIGRATION.md) | in-progress |

> 拆分依据（[REQUIREMENT 规范](../rules/REQUIREMENT.md) §2.1）：「后端基础能力」与「前端配置页」为前置基础 + 上层功能，可独立验收；「composio 迁移下线」为后续独立交付。共 3 项，符合 1 plan ≤ 3 requirement 上限。

## 6. 关键影响点

- **后端**：新增 `modules/mcp-client/`（连接层 + 工具执行 handler）；`tool-execution-dispatcher.service.ts` / `tool.module.ts` 注册动态工具分支；引入 `@modelcontextprotocol/sdk` 依赖。
- **前端**：工具管理页 `/tools` 新增「MCP 工具」Tab（server CRUD + 工具预览 + 绑定），原「工具」Tab 改名「内部工具」；工具管理页/Agent 编辑页展示 `mcp.*` 动态工具。
- **数据库**：新增 MCP server 配置与动态工具缓存集合（server 鉴权凭证加密存储）；`agent.tools` 纳入 `mcp.*`。
- **API**：MCP server 配置 CRUD、工具发现/刷新、动态工具列表接口。
- **文档**：`docs/technical/MCP_TOOL_CLIENT_DESIGN.md`、`docs/api/agents-api.md`、`docs/guide/TOOL_MANAGEMENT_COMPARISON.MD`、feature 追溯表、daily log。

## 7. 风险与依赖

1. **协议差异**：外部 MCP server 的 Streamable HTTP / SSE / stdio 实现质量参差，需统一适配层 + 超时/重连/错误映射兜底。
2. **密钥安全**：server 鉴权凭证需加密落库、不回显明文、审计记录；与现有 `sk-agent-*` AES-256-GCM 治理对齐（REQ-0166）。
3. **治理复用**：动态工具必须复用 `ToolGovernanceService`（限流/熔断/超时/幂等）与 `authorizeToolExecution`，避免出现绕过内置治理的执行旁路。
4. **命名碰撞**：`mcp.<server>.<tool>` 与内置四段式命名隔离；`<server>`/`<tool>` 需归一化防碰撞。
5. **composio 迁移不中断**：先并行（MCP 配置与 composio 代码并存），验证等价后切换，最后下线 `composio.service.ts` 与对应 handler 分支；关注 Exa 主搜 + SERP 兜底的既有行为保留。
6. **依赖已完成**：REQ-0174（MCP server 侧协议/命名经验）、REQ-0166/0167/0168（密钥治理与工具执行鉴权）、PLAN-0278（`mcp.*` 命名空间预留）。

## 8. 备注

- 本 Plan 与 [PLAN-0278](./TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN.md)（命名重构）解耦；命名重构已删除 `executionChannel` 并为 `mcp.*` 预留空间。
- 与 [SEAGULL_MCP_SERVER_PLAN](./SEAGULL_MCP_SERVER_PLAN.md)（PLAN-0277，对外 MCP 端点）方向相反：PLAN-0277 是「Seagull 作为 MCP server 对外暴露」，本 Plan 是「Seagull 作为 MCP client 接入外部」；两者复用同一套工具执行/治理链路，可借鉴 [SEAGULL_MCP_SERVER_CONTRACT](../technical/SEAGULL_MCP_SERVER_CONTRACT.MD) 的命名/错误映射经验。
- 迁移后待清理：`composio.service.ts`、`communication-tool-handler.service.ts`（slack/gmail 分支）、`web-tool-handler.service.ts`（SERP 分支）、dispatcher 与 `tool.module.ts` 中对应注册，以及 `COMPOSIO_API_KEY` / `COMPOSIO_USER_ID` 配置。迁移步骤与清理清单详见 [Composio MCP 迁移指南](../technical/COMPOSIO_MCP_MIGRATION.md)（REQ-0182，迁移源已定为 Composio MCP 网关）。
