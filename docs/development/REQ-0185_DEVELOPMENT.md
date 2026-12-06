# Development: REQ-0185_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0185_DEVELOPMENT |
| 关联 Requirement | [REQ-0185](../requirement/REQ-0185_INTERNAL_TOOL_DRAWER_DEBUG.md) |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [内部工具编辑抽屉收敛与工具调试](../plan/TOOL_INTERNAL_EDIT_DRAWER_DEBUG_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-eb788b0c-b797-43f5-8ca2-e4e97c4d5dac |
| 开发日期 | 2026-11-29 |
| 状态 | 已完成 |

## 2. 实现摘要

重构「内部工具」编辑抽屉：移除基础信息编辑（名称/描述/分类/类型/状态/Schema）与「弃用工具」能力，抽屉 Tab 收敛为「调试 / 设置」。设置 Tab 仅保留开启/停止开关与 prompt 编辑；新增调试 Tab——选择执行 Bot、预填工具 `debugInput` 默认调试输入，提交后通过 `createAgentTask` 触发 agent bot 走真实 tool-calling 调用工具，并以 `streamAgentTaskEvents`（SSE）流式展示响应、工具调用与结果，支持取消。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/types/index.ts` | `Tool` 接口新增 `debugInput?: any`。 |
| `app/frontend/src/pages/Tools.tsx` | 抽屉 Tab 改为「调试/设置」；移除基础信息编辑字段与弃用按钮/`ConfirmDialog`；设置 Tab 仅保留 enabled 开关 + prompt；新增调试交互（bot 选择 + 默认调试输入 + createAgentTask + SSE 流式 + 取消）。列表操作列收敛为「配置」入口。 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 无 | 调试复用 `POST /agents/tasks` + `GET /agents/tasks/:taskId/events` + `POST /agents/tasks/:taskId/cancel`。 |

## 4. 验证结果

- [x] TypeCheck 通过（`tsc --noEmit`）
- [x] 功能逻辑自洽（保存仅提交 `enabled`/`prompt`；调试 prompt 明确 toolId + 参数以稳定产出 tool_call）
- [ ] 联调验证（依赖网关注入 `employeeId` 与真实 agent 执行链路，需联调环境实测）

## 5. 踩坑记录

- 调试需走「agent bot 调用工具」而非直连 `POST /tools/:id/execute`，故复用 `createAgentTask` + SSE；调试 prompt 中显式写入 toolId 与参数，提升 bot 产出目标 tool_call 的稳定性。
- 调试取消需同时处理前端 `AbortController` 与后端 `cancelAgentTask`，taskId 用 ref 暂存以便取消。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
