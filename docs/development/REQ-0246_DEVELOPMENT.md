# Development: REQ-0246_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0246_DEVELOPMENT |
| 关联 Requirement | [REQ-0246](../requirement/REQ-0246_SEAGULL_MCP_RELAYED_AUTH.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | B0008（全栈开发-Van@dev） |
| Agent Session | session-01085456-755a-47a4-9ba0-76ebd2759d8e |
| 开发日期 | 2026-12-18 |
| 状态 | 已完成 |

## 2. Commit 记录

| Commit | 说明 |
|--------|------|
| `a92c829a` | feat(mcp): PLAN-0303 relayed 鉴权 + botSessionAuth 剥离 |
| `e973bc17` | feat(skills): PLAN-0303 全局 bot 身份 token + botSessionAuth 指令 |

## 3. 实现摘要

seagull MCP 端点支持 relay 转发鉴权：`x-seagull-relayed: true` + connector key 时按 `x-seagull-agent-bot-id` 解析 bot（ownership 校验对齐 llm-proxy）；`callTool` 从 `arguments` 顶层剥离 `botSessionAuth`，工具实现无感知。`ToolExecutionContext.auth` 扩展 `relayed` 模式，`executeTool` 信任 relay 已验签。身份 skill 渲染：项目/全局 bot 均渲染 token 生成步骤 + 「调用工具带 `botSessionAuth`」指令。

## 4. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/mcp/mcp.controller.ts` | 新增 relayed 鉴权分支（connector key → employee，`x-seagull-agent-bot-id` → 员工拥有 bot） |
| `app/backend/apps/agents/src/modules/mcp/mcp.service.ts` | `callTool` 剥离 `arguments.botSessionAuth`；relayed 模式传 `{ mode: 'relayed', employeeId, connectorClientId }` |
| `app/backend/apps/agents/src/modules/mcp/mcp.types.ts` | `McpAuthContext` 扩展 `relayed` 联合类型 |
| `app/backend/apps/agents/src/modules/tools/tool-execution-context.type.ts` | `auth.mode` 扩展 `relayed` + employeeId / connectorClientId |
| `app/backend/apps/agents/src/modules/tools/tool-execution.service.ts` | `assertBotKeyAuth` 接受 `relayed` 模式（信任 relay 已验签） |
| `app/backend/apps/agents/src/modules/skills/bot-identity.util.ts` | 项目/全局 bot 均渲染 token 步骤 + `botSessionAuth` 指令 |

## 5. 验证结果

- [x] 单元测试通过（mcp.service 16 passed、mcp.controller 5 passed、bot-identity 通过）
- [x] TypeScript 类型检查通过（`nest build agents` 通过）
- [x] eslint 通过（改动文件 0 warning / 0 error）
- [x] 功能验证：relayed 请求按 header 解析 bot；工具实现参数不含 `botSessionAuth`

## 6. 踩坑记录

- `ToolExecutionService.executeTool` 内部 `assertBotKeyAuth` 硬性要求 `agent-api-key`，relayed 路径必须同步扩展该断言，否则 relayed MCP 工具调用会在执行层被拒。

## 7. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
