# Requirement: REQ-0169_INTERNAL_RUNTIME_HTTP

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0169 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md)（跨 AGENT_RUNTIME） |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-8a4fe426-e714-4bac-84de-665be0fe14f7 |
| 状态 | done |
| 创建日期 | 2026-11-28 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

内部 agent loop（`AgentExecutorService.executeWithToolCalling`）当前**进程内直调** `toolService.executeTool()`，不经过网关、不产生凭证。统一鉴权后，内部 runtime 也要**物理走 HTTP 网关**并出示 bot key（`sk-agent-*`）。

### 2.2 目标

内部 runtime 的每一次工具调用改为 HTTP 调网关 `/api/tools/:id/execute`，Bearer 为该执行 agent 的 `sk-agent-*`；全量盘点并迁移所有 `toolService.executeTool` 调用点。

### 2.3 验收条件

- [ ] `agent-executor.service.ts` 的 `toolService.executeTool` 进程内直调改为 HTTP 调网关 + bot key。
- [ ] 全量盘点所有 `toolService.executeTool` 调用点（AgentTaskWorker / 编排 / meeting 等）一并迁移。
- [ ] 运行时能取到执行 agent 的 `sk-agent-*` 明文（依赖 REQ-0166 `getKeyPlaintext`）。
- [ ] agents → gateway → agents 自环连通、无死锁，延迟可接受。

## 3. 技术方案摘要

- 新增内部 HTTP 工具调用客户端（复用 `InternalApiClient` 或新建 `ToolHttpClient`），Bearer `sk-agent-*`。
- 运行时通过 `getKeyPlaintext(agentId)` 取明文（受控）。
- 替换 `AgentExecutorService` 及所有 `toolService.executeTool` 调用点。

### 影响范围

- **后端**：`agent-executor.service.ts`、`AgentTaskWorker`、编排/会议等所有内部 tool 调用点、新增内部 HTTP 客户端。
- **API**：内部调用走网关 `/api/tools/:id/execute`。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0169_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **自环 + 延迟**是主要风险：agents → gateway → agents 每轮 tool-call 多一跳，需性能/连通性验证。
- 内部走 HTTP 的目标地址默认**网关(3100)**；若延迟不可接受可退化为「直连 agents 的同一鉴权端点」，开发时评估。
- 调用点盘点必须全量 grep `toolService.executeTool`，漏迁会让部分内部路径仍走旧鉴权。
