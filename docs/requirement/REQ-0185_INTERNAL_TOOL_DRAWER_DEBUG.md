# Requirement: REQ-0185_INTERNAL_TOOL_DRAWER_DEBUG

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0185 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [内部工具编辑抽屉收敛与工具调试](../plan/TOOL_INTERNAL_EDIT_DRAWER_DEBUG_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-eb788b0c-b797-43f5-8ca2-e4e97c4d5dac |
| 状态 | in-review |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-11-29 |

## 2. 需求描述

### 2.1 背景

内部工具均由 seed 创建，基础信息（名称/描述/分类/类型/状态/Schema）与「弃用」应由系统维护，前端编辑抽屉不应开放这些能力。抽屉应聚焦运维真正需要的三项：开启/停止、prompt 修改、工具调试。

### 2.2 目标

重构「内部工具」编辑抽屉，移除基础信息编辑与弃用能力，只保留并完善：

1. **开启/停止**：通过 `enabled` 开关控制工具启停。
2. **prompt 修改**：编辑工具级 `prompt`。
3. **工具调试**：先选执行 bot，工具内置「默认调试输入」预填，提交后触发 agent bot 调用该工具并流式展示结果。

### 2.3 验收条件

- [ ] 抽屉不再展示/提交名称、描述、分类、类型、状态、输入/输出 Schema 编辑字段。
- [ ] 抽屉不再展示「弃用工具」按钮；列表「操作」列不再展示「弃用」按钮。
- [ ] 抽屉保留「开启/停止」开关与「prompt」编辑，保存仅提交 `enabled` 与 `prompt`。
- [ ] 抽屉新增「调试」Tab：包含「执行 bot」选择器（复用 agent 列表）与「默认调试输入」预填（来自 `debugInput`）。
- [ ] 调试提交后调用 `POST /agents/tasks` 创建任务，并通过 `GET /agents/tasks/:taskId/events`（SSE）流式展示 token/tool/result 事件，支持取消与错误态展示。

## 3. 技术方案摘要

- `types/index.ts` 的 `Tool` 接口补 `debugInput?: any`。
- `Tools.tsx` 的 `ToolActionDrawer`：
  - 移除 name/description/category/type/status/inputSchema/outputSchema 状态与控件，`handleSave` 仅提交 `{ enabled, prompt }`。
  - 移除弃用相关 state、按钮与 `ConfirmDialog`；移除 `deprecateToolMutation`/`onDeprecate` 传参。
  - Tab 从「执行 / 修改」改为「调试 / 设置」。
  - 「设置」Tab：开启/停止开关 + prompt 文本域。
  - 「调试」Tab：bot 选择器 + 默认调试输入（JSON 文本域，预填 `debugInput`），提交后 `agentService.createAgentTask` + `agentService.streamAgentTaskEvents`，渲染流式 token/工具事件/最终结果，支持取消（`cancelAgentTask`）。
- 调试 prompt 构造：以「调用工具 `<toolId>`（`<name>`），按以下输入执行调试：`<debugInput>`」为任务描述，明确工具 ID 与参数，确保 bot 稳定产出目标 tool_call。

### 影响范围

- **后端**：无（复用 `POST /agents/tasks` + SSE）。
- **前端**：`types/index.ts`、`pages/Tools.tsx`。
- **数据库**：无。
- **API**：复用 `POST /agents/tasks`、`GET /agents/tasks/:taskId/events`、`POST /agents/tasks/:taskId/cancel`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0185_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 调试依赖网关 `userContext.employeeId`，若受限则回退后端 `POST /tools/:id/debug` 端点。
- 调试结果与现有 `ToolCallLogs`/执行日志解耦：调试走 agent task 链路，日志由 agent 运行链路记录。
