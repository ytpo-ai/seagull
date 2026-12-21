# Development: REQ-0252_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0252_DEVELOPMENT |
| 关联 Requirement | [REQ-0252](../requirement/REQ-0252_MCP_BOT_SESSION_AUTH_SCHEMA.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d66666655ffeCsilRNm5CS3hM3 |
| 开发日期 | 2026-12-22 |
| 状态 | 已完成 |

## 2. 实现摘要

把 `botSessionAuth` 从「不进 schema 的约定参数」改为「显式注入每个 seagull 工具 inputSchema 的可选字段（不 required）」，让 agent 在 MCP `tools/list` 与 `show-schema` 的工具 schema 里直接看到该字段并按契约传参，避免首次调用漏传触发 relay 403 `bot_session_auth_required`。

核心做法：在 `ToolRegistryService` 新增 private `injectBotSessionAuth(schema)`，向 schema 的 `properties` 注入 `botSessionAuth: { type: 'string', description }`（不改 `required`），并在 MCP 投影层两个出口 `toMcpTool`（`tools/list`）与 `getToolInputContract`（`show-schema`）返回前调用。注入仅发生在投影层，工具存储 `inputSchema` 与实现参数不变；`mcp.service` 的 `stripBotSessionAuth` 剥离逻辑不动。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/tools/tool-registry.service.ts` | 新增导出常量 `BOT_SESSION_AUTH_DESCRIPTION`；新增 private `injectBotSessionAuth(schema)`（向 `properties` 注入 `botSessionAuth`，保留原 `required`）；`getToolInputContract` 与 `toMcpTool` 返回前调用注入 |
| `app/backend/apps/agents/src/modules/tools/tool-registry.service.spec.ts` | 更新 3 个 `getToolInputContract` 用例断言（`properties` 多 `botSessionAuth`，第 2 个用例 length 4→5）；新增 `toMcpTool` 注入用例（`properties.botSessionAuth` 存在、`required` 不含）与「无 schema 工具仍注入」用例 |

### 前端

无。

### 数据库 / Schema

无（不改工具存储 schema）。

## 4. 验证结果

- [x] 单元测试通过：`tool-registry.service.spec.ts` 5/5 通过；`mcp.service.spec.ts` 剥离用例不回归（`apps/agents/src/modules/mcp` 4 套件 26 用例全绿）。
- [ ] Lint / TypeCheck 通过（未单独执行，jest 经 ts-jest 编译通过）
- [x] 功能验证通过：`toMcpTool` 与 `getToolInputContract` 输出均含 `botSessionAuth`（可空、不在 `required`）
- 验证说明：`npx jest apps/agents` 全量中，`tool-registry.service.spec.ts`、`mcp` 模块、`tool.service.spec.ts`、`tool-execution-dispatcher.service.spec.ts` 等与本次改动相关的套件全绿。存在 8 个与本需求无关的既有失败套件（见 §5 备注），非本次引入。

## 5. 踩坑记录

- `getToolInputContract` 同时被内部 `agent-executor.service`（schema hint / preflight）与 MCP `show-schema`（`tool-execution-dispatcher.getToolSchema`）复用。注入后内部路径的 schema hint 也会多展示 `botSessionAuth`（可选字段），因字段不 required，preflight 校验与执行不受影响；与 plan §13 决策一致。
- `agents` 模块全量 jest 存在 8 个既有失败套件（与本次无关，均为构造器参数数量 `TS2554` 编译错误或断言/加密环境问题）：`meeting-tool-handler.service.spec.ts`、`identity-kernel.renderer.spec.ts`、`agent-api-key.service.spec.ts`、`agent-executor.service.spec.ts`、`context-assembler.service.spec.ts`、`agent-run-score.service.spec.ts`、`dashboard.service.spec.ts`、`llm-log.service.spec.ts`。这些文件不在本次改动范围内。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
