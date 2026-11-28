# Plan: MCP_TOOL_CLIENT_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0279 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | session-00000c9c-9beb-4ff0-9e9a-106db61fad2e |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-11-29 |

## 2. 背景

当前外部系统（slack/gmail/serp）通过代码硬接入（`composio.service.ts` + `communication-tool-handler`/`web-tool-handler`），扩展新外部工具需改代码、发版。期望像 DSH 等 harness 一样，由前端提供 **MCP 工具配置页面**，直接配置外部 MCP server，实现外部系统调用，无需写代码。

现状：
- 已有 **MCP Server** 能力（`POST /api/v1/mcp`，REQ-0174）：把 Seagull 内置工具对外暴露。
- **缺失 MCP Client** 能力：连接外部 MCP server、发现并接入其工具。

## 3. 目标

1. 后端新增 MCP Client 模块：连接外部 MCP server（SSE/Streamable HTTP/stdio），`tools/list` 发现 + `tools/call` 执行外部工具。
2. 前端新增 MCP 工具配置页面：配置 MCP server（URL/命令/鉴权），一键接入/刷新工具，绑定到 agent。
3. 以 MCP 动态工具逐步替代 composio 代码接入（slack/gmail/serp），最终移除 `composio.service.ts` 与对应 handler。
4. 动态 MCP 工具使用独立命名（如 `mcp.<server>.<tool>`），不混入内置四段式命名体系。

## 4. 执行步骤（暂不开发，待启动时细化）

1. [ ] 设计 MCP Client 模块边界与动态工具注册/执行链路（含鉴权、超时、错误映射）。
2. [ ] 实现后端 MCP Client 连接层（SSE/Streamable HTTP/stdio）+ 工具发现与缓存。
3. [ ] 设计动态 MCP 工具的存储模型与命名（`mcp.<server>.<tool>`）及 agent 绑定。
4. [ ] 前端 MCP 工具配置页面：server 配置表单 + 工具列表预览 + 启用/绑定。
5. [ ] 迁移 slack/gmail/serp 到 MCP 配置，移除 composio 代码接入。

## 5. Requirement 拆解

> 暂未拆解（本 Plan 仅落盘、不开发；启动时再按全局编号拆解 REQ）。

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| — | — | — | — |

## 6. 关键影响点

- **后端**：新增 `modules/mcp-client`（或扩展 `modules/mcp`）+ 动态工具执行接入 `tool-execution` 链路。
- **前端**：新增 MCP 配置页面 + 工具管理页展示动态工具。
- **数据库**：动态 MCP server/工具存储模型。
- **API**：MCP server 配置 CRUD、工具发现/刷新接口。
- **文档**：API 文档、guide、feature 追溯。

## 7. 风险与依赖

- 外部 MCP server 协议差异（SSE vs Streamable HTTP vs stdio）需统一适配层。
- 动态工具鉴权与限流需复用现有治理（`ToolGovernanceService`）。
- composio 迁移需保证能力不中断（先并行，后下线）。

## 8. 备注

本 Plan 与 PLAN-0278（命名重构）解耦；命名重构已将 `executionChannel` 概念移除，为 MCP 动态工具的独立命名体系（`mcp.*`）预留了空间。
