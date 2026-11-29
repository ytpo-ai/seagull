# Plan: TOOL_CALL_LOG_PAGE_RELOCATION_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0280（全局唯一编号，登记于 `docs/plan/INDEX.md`） |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 需求管理 ID | —（拆分为 REQ-0183） |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | session-ed30a430-fe19-467e-a89a-95c3ddce88de |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-29 |

## 2. 背景

Seagull 管理台「智能体管理 → Tools」页当前用 Tab 承载「内部工具 / MCP 工具 / 调用日志」。其中「调用日志」Tab 本质是**全局可观测数据**（跨 bot/tool 的调用记录），与「工具管理」的管理语义不符，且已违反 `docs/rules/UI.md` 多项规则：

1. 后端 `GET /tools/executions/history` 全量返回所有执行记录，前端 `executions.slice(0, 20)` 硬编码取前 20 条，无分页/筛选/排序（§5.5.19/§5.5.20）。
2. 日志列直接显示原始 `agentId` 与英文状态枚举（§5.1.1/§5.1.2）。
3. Tools 页为支撑「统计卡片 + 工具列表摘要」将**全量执行记录拉进内存**，违反「列表链路绝不加载正文内容」的 FRONTEND_GUIDELINE §6.1。

产品文档 `docs/product/ui/MCP_TOOL_CLIENT.md` §9 已把「调用日志迁出到数据状态」列为 Deferred 项，本计划将其落地。

## 3. 目标

1. 将「调用日志」从 Tools 页迁出，在侧边栏「数据状态」分组新增独立页面「工具调用日志」（路由 `/tool-call-logs`），与「LLM 日志」「日志查询」并列。
2. 后端提供**分页 + 筛选 + 排序**的执行日志查询端点，并富化 `toolName`/`agentName`。
3. 后端提供轻量**聚合摘要**端点，替代 Tools 页对全量 executions 的依赖。
4. 按 `docs/rules/UI.md` 标准，一并修复 Tools 页的 UI/交互问题（语义色、原生 alert/confirm、英文枚举、伪卡片、抽屉组件化等）。

## 4. 执行步骤

1. [ ] **后端**：`tool-registry.service.ts` 注入 `Agent` 模型，新增 `getToolExecutionsPage(query)`（筛选 status/agentId/toolId/时间范围、排序 timestamp、分页、富化 toolName/agentName）与 `getToolExecutionSummary()`（`totalExecutions`/`last24hCount`/`perTool` 摘要含 lastExecutedAt）。
2. [ ] **后端**：`tool.service.ts` 透传两个新方法；`tool.controller.ts` 新增 `GET /tools/executions`（分页）与 `GET /tools/executions/summary`（聚合），保留旧 `history`/`stats` 兼容。
3. [ ] **前端 service**：`toolService.ts` 新增 `getToolExecutionsPage`/`getToolExecutionSummary` 与对应类型。
4. [ ] **前端页面**：新增 `pages/ToolCallLogs.tsx`（参照 LlmLogs 语义色 + 筛选/排序/分页/四态；状态中文标签 + 语义色；工具/Agent 显示 name）。
5. [ ] **路由与导航**：`App.tsx` 注册 `/tool-call-logs`；`Layout.tsx`「数据状态」分组新增「工具调用日志」。
6. [ ] **Tools 页瘦身 + UI 合规**：移除「调用日志」Tab 及 `activeTab==='logs'` 分支；统计卡片与列表摘要改走 summary 接口；修复语义色/原生 alert·confirm/英文枚举/伪卡片/抽屉组件化等 UI 问题。
7. [ ] **验证与文档**：前端 lint/build、后端 lint/typecheck/test；更新 product/ui 与 feature 文档 + development 记录。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0183 | 工具调用日志迁至「数据状态」新页面 + Tools 页 UI 合规修复 | [REQ-0183_TOOL_CALL_LOG_PAGE_RELOCATION](../requirement/REQ-0183_TOOL_CALL_LOG_PAGE_RELOCATION.md) | in-progress |

## 6. 关键影响点

- **后端（agents 服务）**：`modules/tools/tool-registry.service.ts`（分页 + summary + 富化）、`tool.service.ts`、`tool.controller.ts`。
- **数据库**：无新集合；建议为 `agent_tool_executions.timestamp`/`status`/`resolvedToolId`/`agentId` 已有/新增索引以支撑分页筛选（本计划不改迁移，索引如缺在运维侧补充）。
- **前端**：`services/toolService.ts`、`pages/ToolCallLogs.tsx`（新增）、`pages/Tools.tsx`（瘦身 + UI 修复）、`App.tsx`、`components/Layout.tsx`。
- **文档**：`docs/product/ui/MCP_TOOL_CLIENT.md`、`docs/feature/AGENT_TOOL.md`、`docs/development/REQ-0183_DEVELOPMENT.md`。

## 7. 风险与依赖

- **旧端点兼容**：`GET /tools/executions/history` 被 legacy `agent-client.service.ts#getToolExecutions` 以 `ToolExecution[]` 转发（当前无实际调用方）。采用「新增端点、保留旧端点」策略，不改历史响应结构，避免回归。
- **Tools 页统计回归**：统计卡片与列表摘要当前依赖全量 executions，须在 `summary` 接口补齐 `totalExecutions`/`last24hCount`/`perTool.lastExecutedAt` 后再切换，避免迁移后统计缺失。
- **富化字段来源**：`toolName` 由 `resolvedToolId` 反查 `agent_tools`（按 `id`/`canonicalId` 双键）；`agentName` 由 `agentId` 反查 `agents`，查不到回退显示 id（仅无 name 时回退）。
- **鉴权**：复用 agents 服务现有人类鉴权（与 `/tools/executions/history` 同权），无新增依赖。

## 8. 备注

- 页面命名「工具调用日志」与侧边栏「LLM 日志」「日志查询」保持中文风格一致；路由 `/tool-call-logs`。
- 新页列为「标识（工具 + Agent）+ 状态 + 归属（taskId/trigger）+ 参数/结果摘要 + 时间」，列进详情不在本计划范围（参数/结果用摘要截断 + title 悬浮全文）。
