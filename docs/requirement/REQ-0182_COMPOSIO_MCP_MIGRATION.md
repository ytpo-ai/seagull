# Requirement: REQ-0182_COMPOSIO_MCP_MIGRATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0182 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [MCP_TOOL_CLIENT_PLAN](../plan/MCP_TOOL_CLIENT_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-e9bdedcc-6ab9-4766-9f99-a9866857fc92 |
| 状态 | in-progress |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-11-29 |

## 2. 需求描述

### 2.1 背景

slack/gmail/serp 目前通过 `composio.service.ts` + `communication-tool-handler.service.ts` + `web-tool-handler.service.ts` 代码硬接入。待 REQ-0180/0181 提供 MCP 动态接入能力后，将这三个外部系统迁到 MCP 配置，最终移除 composio 代码接入，实现「扩展外部工具无需改代码」。

### 2.2 目标

1. 以 MCP 配置方式接入 slack/gmail/serp，能力与现有 composio 接入等价。
2. 并行验证等价后切换，最终移除 composio 代码接入与相关配置。

### 2.3 验收条件

- [ ] slack/gmail/serp 通过 MCP server 配置接入后，`tools/call` 行为与现有等价（含 Exa 主搜 + SERP 兜底的既有行为保留）。
- [ ] 并行期：MCP 配置与 composio 代码并存，对比验证通过后切换 `agents.tools[]` 绑定到 `mcp.*`。
- [ ] 下线后移除：`composio.service.ts`、`communication-tool-handler.service.ts`（slack/gmail 分支）、`web-tool-handler.service.ts`（SERP 分支）、dispatcher 与 `tool.module.ts` 对应注册。
- [ ] 工具 seed 移除 composio 3 工具；清理 `COMPOSIO_API_KEY` / `COMPOSIO_USER_ID` 配置与 `.env.example` 对应项。
- [ ] typecheck / lint / 单测通过，无残留 composio 引用。

## 3. 技术方案摘要

- 迁移源已定：**Composio MCP 网关**（复用现有 `COMPOSIO_API_KEY` 项目 key，`x-api-key` 鉴权，URL 由 Composio 后台/API 生成）。
- 分三步：并行（MCP 配置 + composio 代码并存）→ 切换（`agents.tools[]` 指向 `mcp.composio.*`）→ 下线（删代码 + 配置 + seed）。
- 前端已支持 `x-api-key` 鉴权字段（REQ-0181）；后端 MCP client 已支持任意 header（REQ-0180）。
- 详细步骤见 [Composio 迁移指南](../technical/COMPOSIO_MCP_MIGRATION.md)。

### 影响范围

- **后端**：移除 composio 代码接入与相关 handler 分支、dispatcher/module 注册、seed 工具、`COMPOSIO_*` 配置。
- **前端**：工具管理页/Agent 编辑页工具列表从 composio 工具切换为 `mcp.*` 动态工具（无独立 UI 改动，复用 REQ-0181 展示）。
- **数据库**：`agent.tools` 绑定迁移；工具集合删除 composio 3 工具。
- **API**：无新增；`GET /tools/registry` 返回的 composio 工具移除。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0182_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0180（后端连接层）与 REQ-0181（前端配置页）已完成。
- **第一阶段已完成（数据下线 + seed 移除）**：迁移指南 + `x-api-key` 鉴权支持；`builtin-tool-catalog.ts` 移除 3 个 composio 工具定义、`scripts/seed/role.ts` 移除角色绑定、`TOOL_IDS_TO_PURGE_ON_SYNC` 增加 3 个 composio ID、迁移脚本 `remove-deleted-builtin-tools.ts` 增加 `agent_toolkits` 清理。
- **待办（composio 代码下线，暂缓）**：`composio.service.ts` + `communication-tool-handler`/`web-tool-handler` 的 slack/gmail/serp 分支 + dispatcher case + `tool.module.ts` 注册 + `@composio/core` 依赖 + `COMPOSIO_*` 配置，需运维在 Composio 侧生成 MCP URL → 配置 + 发现 → 绑定 agent 验证等价后执行。
- 迁移期间需保证能力不中断（先并行、后下线）；关注 Exa 主搜 + SERP 兜底行为保留。
