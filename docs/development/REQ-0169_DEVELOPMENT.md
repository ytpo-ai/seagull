# Development: REQ-0169_INTERNAL_RUNTIME_HTTP

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0169_DEVELOPMENT |
| 关联 Requirement | [REQ-0169_INTERNAL_RUNTIME_HTTP](../requirement/REQ-0169_INTERNAL_RUNTIME_HTTP.md) |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-2008314b-53d9-42fc-ab61-d6ebb0bf4554 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

内部 agent loop 的进程内直调 `toolService.executeTool` 改为**物理走 HTTP 网关 + bot key**：新增 `ToolHttpClient`（目标 `GATEWAY_SERVICE_URL=3100`），运行时经 `AgentApiKeyService.getRuntimeKeyPlaintext` 取 `sk-agent-*` 明文作为 Bearer。全量盘点确认唯一内部调用点为 `agent-executor.service.ts`，替换为 `toolService.executeToolViaGateway`。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/tools/tool-http-client.service.ts`（新增） | 内部 HTTP 工具调用客户端 |
| `app/backend/apps/agents/src/modules/tools/tool.service.ts` | 新增 `executeToolViaGateway` facade |
| `app/backend/apps/agents/src/modules/tools/tool.module.ts` | 提供/导出 `ToolHttpClient` |
| `app/backend/apps/agents/src/modules/agent-api-keys/agent-api-key.service.ts` | 新增 `getRuntimeKeyPlaintext` |
| `app/backend/apps/agents/src/modules/agents/agent-executor.service.ts` | 内部 tool 调用改走 HTTP |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 无 |

## 4. 验证结果

- [x] TypeCheck 通过（`nest build agents`）
- 验证说明：唯一 `toolService.executeTool` 内部调用点已迁移；自环路径为 agents → gateway(3100) → agents。

## 5. 踩坑记录

- `getRuntimeKeyPlaintext` 查询条件 `$ne: null` 与 `$ne: ''` 不能同对象并存，用 `$nin: [null, '']` 代替。
- HTTP 返回为纯 JSON（非 Mongoose doc），`extractToolResultPayload` 直接读 `.result.data` 兼容。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
