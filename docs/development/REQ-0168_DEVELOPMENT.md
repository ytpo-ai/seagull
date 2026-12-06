# Development: REQ-0168_TOOL_EXEC_AUTH_UNIFY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0168_DEVELOPMENT |
| 关联 Requirement | [REQ-0168_TOOL_EXEC_AUTH_UNIFY](../requirement/REQ-0168_TOOL_EXEC_AUTH_UNIFY.md) |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-2008314b-53d9-42fc-ab61-d6ebb0bf4554 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

工具执行鉴权统一为 **bot key / project key / 内部上下文** 三条：`AgentToolAuthGuard` 重写（bot key → `resolveAgentByKey`；project key → `x-project-api-key-context`；内部 HMAC → body.agentId），删除 JWT 分支。`authorizeToolExecution` 增加 project key 的项目归属 + 白名单校验，bot key 要求 agent 活跃；`internal-context.middleware` 对 `POST /api/tools/:id/execute` 豁免 HMAC 并解码网关上下文。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/tools/agent-tool-auth.guard.ts` | 重写为 bot/project/internal 三分支 |
| `app/backend/apps/agents/src/modules/tools/tool.controller.ts` | execute 构造 auth 上下文（mode/keyId/projectId/allowedAgentIds） |
| `app/backend/apps/agents/src/modules/tools/tool-execution.service.ts` | `authorizeToolExecution` 增加 project key 校验、bot key 活跃校验 |
| `app/backend/apps/agents/src/modules/tools/tool-execution-context.type.ts` | auth 模式类型扩展 |
| `app/backend/apps/agents/src/security/internal-context.middleware.ts` | 执行端点 HMAC 豁免 + 解码 project/agent key 上下文 |
| `app/backend/apps/agents/src/modules/tools/tool.module.ts` | 导入 `AgentApiKeyModule` |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 授权读 `agents.projectId/projectRole`（REQ-0165） |

## 4. 验证结果

- [x] TypeCheck 通过（`nest build agents`）
- [x] 单元测试通过（`tool-execution.service.spec.ts`、`tool-execution-dispatcher.service.spec.ts`）
- 验证说明：授权统一后不再出现 `ak_live/as_live`→JWT 分支。

## 5. 踩坑记录

- `agentModel.select()` 需额外包含 `projectId` 才能做 project key 归属校验。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
