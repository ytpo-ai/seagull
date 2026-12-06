# Requirement: REQ-0180_MCP_CLIENT_BACKEND

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0180 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [MCP_TOOL_CLIENT_PLAN](../plan/MCP_TOOL_CLIENT_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-e9bdedcc-6ab9-4766-9f99-a9866857fc92 |
| 状态 | done |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-11-29 |

## 2. 需求描述

### 2.1 背景

Seagull 已有「对外 MCP server」能力（REQ-0174，`modules/mcp/`），但缺少「作为 MCP client 接入外部 MCP server」的能力。当前外部系统（slack/gmail/serp）通过 `composio.service.ts` 代码硬接入，扩展需改代码发版。本需求落地后端 MCP Client 连接层与动态工具执行链路，为前端配置页（REQ-0181）与 composio 迁移（REQ-0182）打底。

### 2.2 目标

1. 引入官方 `@modelcontextprotocol/sdk`，实现连接外部 MCP server 的三传输适配（Streamable HTTP / SSE / stdio）。
2. 通过 `initialize` + `tools/list` 发现外部工具，工具清单落库缓存并支持刷新。
3. 动态工具以 `mcp.<server>.<tool>` 命名注册进现有工具体系，`tools/call` 复用 `ToolExecutionService.executeTool` + `ToolGovernanceService` 执行，不新建旁路。
4. server 鉴权凭证（token/header）加密落库、接口不回显明文。

### 2.3 验收条件

- [ ] 新增 `modules/mcp-client/`（与 `modules/mcp/` server 侧隔离），支持 Streamable HTTP / SSE / stdio 三传输连接外部 MCP server。
- [ ] 连接管理：lazy connect、健康检查、断线重连、超时与错误映射（外部错误映射为工具级失败）。
- [ ] `tools/list` 发现外部工具并落库缓存，支持手动/定时刷新；`GET /tools/registry` 合并内置 + 动态 `mcp.*` 工具视图。
- [ ] 动态工具命名 `mcp.<server>.<tool>`（`<server>`/`<tool>` 归一化到安全字符集，防碰撞），与内置四段式命名隔离。
- [ ] `tools/call` 经 dispatcher 新增 mcp-client 分支路由到外部 server，结果经 `normalizeToolResult` / `sanitizeToolOutput` 归一化。
- [ ] server 鉴权凭证 AES-256-GCM 加密落库（对齐 REQ-0166），配置读取/更新接口不回显明文，编辑留空表示不修改。
- [ ] 单测覆盖：三传输连接、发现缓存、动态工具执行、鉴权凭证加解密、错误映射。

## 3. 技术方案摘要

- 传输层采用 `@modelcontextprotocol/sdk` 的 `Client` + `StreamableHTTPClientTransport` / `SSEClientTransport` / `StdioClientTransport`；stdio 需自管子进程生命周期（spawn、env 注入 secret、退出清理）。
- 动态工具执行沿用 `ToolExecutionService.executeTool` → `authorizeToolExecution` + `ToolGovernanceService`（限流/熔断/超时/幂等/审计）。
- 命名/错误映射经验参考 [SEAGULL_MCP_SERVER_CONTRACT](../technical/SEAGULL_MCP_SERVER_CONTRACT.MD) §6.1。
- 详细设计启动时落盘 `docs/technical/MCP_TOOL_CLIENT_DESIGN.md`。

### 影响范围

- **后端**：新增 `modules/mcp-client/`；`tool-execution-dispatcher.service.ts` / `tool.module.ts` 注册动态工具分支；引入 `@modelcontextprotocol/sdk` 依赖。
- **前端**：无（本需求后端为主，前端依赖 REQ-0181）。
- **数据库**：新增 MCP server 配置集合（鉴权凭证加密）与动态工具缓存集合。
- **API**：MCP server 配置 CRUD、工具发现/刷新、动态工具列表接口。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0180_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖已完成：REQ-0166/0167/0168（密钥治理与工具执行鉴权）、REQ-0174（MCP 协议/命名经验）、PLAN-0278（`mcp.*` 命名空间预留）。
- 与 REQ-0181（前端配置页）、REQ-0182（composio 迁移）共同组成 PLAN-0279 的 3 个 requirement。
