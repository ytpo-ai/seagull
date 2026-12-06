# Development: REQ-0171_ROCK_DEPLOY_MCP_DIALOG

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0171_DEVELOPMENT |
| 关联 Requirement | [REQ-0171_ROCK_DEPLOY_MCP_DIALOG](../requirement/REQ-0171_ROCK_DEPLOY_MCP_DIALOG.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-2008314b-53d9-42fc-ab61-d6ebb0bf4554 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

Rock 部署 bot 不再主动部署 MCP：单 bot 部署确认弹窗新增「是否同时部署该 bot 的 MCP 工具」勾选（默认不勾选），`deployBot(id, wireProtocol, deployMcp)` 把用户选择透传到部署 skill 提示词（`deployPrompt` 按开关附加/省略 MCP 指令）。批量部署 `deployAll` 默认 `deployMcp=false`（不部署 MCP）。

## 3. 代码改动点

### 后端（Rock 仓库 workspace/rock）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-bot-manager/src/index.ts` | `deployBot` 增加 `deployMcp?`；`ResolvedDeployBot` 增加 `deployMcp`；`deployPrompt` 按开关注入 MCP 指令 |

### 前端（Rock）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-bot-manager/src/client/RockBotManagerSection.tsx` | 部署确认弹窗新增 MCP 勾选（`Checkbox`），`deployOne` 透传 `deployMcp` |
| `packages/rock/rock-bot-manager/src/client/locales.ts` | 新增 `deploy.confirm.mcp`（英/中） |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 无 |

## 4. 验证结果

- [x] TypeCheck 通过（Rock `pnpm run typecheck` 5/5 gates）
- 验证说明：确认弹窗默认不勾选 MCP，确认后写入；取消不写（本次仅执行工具配置）。

## 5. 踩坑记录

- Rock `@Remote` 公共方法参数**不得有默认值**（Typert gate 拒绝），改为可选参数 + 方法体 `?? false`。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
