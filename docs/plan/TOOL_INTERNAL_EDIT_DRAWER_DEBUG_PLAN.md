# Plan: 内部工具编辑抽屉收敛与工具调试

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0281 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 需求管理 ID | — |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-eb788b0c-b797-43f5-8ca2-e4e97c4d5dac |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-29 |

## 2. 背景

「智能体管理 → 工具管理」的「内部工具」Tab 下，所有内部工具均由系统通过 seed（`builtin-tool-catalog.ts`）创建。当前编辑抽屉（`Tools.tsx` 的 `ToolActionDrawer`）复用了「执行 / 修改」两个 Tab，「修改」Tab 允许编辑名称、描述、分类、类型、状态、输入/输出 Schema，并提供「弃用工具」入口。

对 seed 创建的内部工具而言，这些基础信息由 seed 统一维护，不应在前端被改写；「弃用」能力也不适用于内置工具。编辑抽屉应收敛为只承载运维真正需要的三项能力：**开启/停止、prompt 修改、工具调试**。

## 3. 目标

1. 内部工具编辑抽屉**移除**基础信息编辑（名称/描述/分类/类型/状态/Schema）与「弃用工具」能力。
2. 抽屉**保留**：① 开启/停止（`enabled`）；② 工具 prompt 修改（`prompt`）。
3. 抽屉**新增**「工具调试」：UI 先选一个执行 bot，工具内置「默认调试输入」内容，点击提交后触发 agent bot 走完整 tool-calling 去调用该工具并流式回传结果。

## 4. 执行步骤

1. [ ] 后端：`tool.schema.ts` 新增 `debugInput` 字段；`builtin-tool-catalog.ts` 为每个内置工具补「默认调试输入」；`tool-registry.service.ts` 的 `getToolRegistry()` 返回透出 `debugInput`。
2. [ ] 前端类型：`types/index.ts` 的 `Tool` 补 `debugInput?`；`toolService.ts` 类型对齐。
3. [ ] 前端抽屉重构：`ToolActionDrawer` 移除基础信息编辑与弃用，Tab 收敛为「调试 / 设置」，「设置」只保留开启/停止开关 + prompt；列表「操作」列移除「弃用」。
4. [ ] 前端调试交互：选执行 bot + 预填默认调试输入 → 构造调试 prompt → `createAgentTask` → `streamAgentTaskEvents` 流式展示结果，含取消与错误态。
5. [ ] 验证与收尾：后端 lint/typecheck/test、前端 lint/build；更新 feature 文档追溯表；Git Commit。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0184 | 工具默认调试输入（debugInput）数据模型 + seed + registry 透出 | [链接](../requirement/REQ-0184_TOOL_DEBUG_INPUT.md) | draft |
| REQ-0185 | 内部工具编辑抽屉收敛（开启/停止 + prompt 修改 + 工具调试） | [链接](../requirement/REQ-0185_INTERNAL_TOOL_DRAWER_DEBUG.md) | draft |

## 6. 关键影响点

- **后端**：`tool.schema.ts`（新增字段）、`builtin-tool-catalog.ts`（seed 默认调试输入）、`tool-registry.service.ts`（registry view 透出）。
- **前端**：`types/index.ts`、`services/toolService.ts`、`pages/Tools.tsx`（抽屉重构 + 调试交互）。
- **数据库**：`agent_tools` 集合新增 `debugInput` 字段（随 seed `sync` 对齐，无需独立迁移脚本）。
- **API**：`GET /tools/registry` 返回新增 `debugInput` 字段；调试复用 `POST /agents/tasks` + `GET /agents/tasks/:taskId/events`。
- **文档**：`docs/feature/AGENT_TOOL.md` 需求追溯表与功能设计。

## 7. 风险与依赖

- **网关用户上下文**：`POST /agents/tasks` 依赖 `employeeId`（网关注入），需确认管理端登录态下能正常创建 task；若受限，需回退为后端新增 `POST /tools/:id/debug` 端点统一构造调试 prompt。
- **seed 回填**：新增 `debugInput` 后存量工具随 seed 默认 `sync` 模式 `$set` 对齐，无需额外迁移脚本。
- **调试 prompt 可靠性**：调试 prompt 需明确工具 ID 与默认调试输入，确保 bot 稳定产出目标 tool_call（Step 4 需实测验证）。
- **执行链路**：调试走真实 agent 运行链路，依赖 agent 已授权该工具、模型与密钥可用。

## 8. 备注

- 「工具调试」≠ 现有「执行」Tab（直连 `POST /tools/:id/execute`）：调试强调「agent bot 调用工具」的真实链路，故复用 `createAgentTask` 而非直连执行。
- 「开启/停止」沿用现有 `enabled` 字段，通过 `PUT /tools/:id` 提交。
