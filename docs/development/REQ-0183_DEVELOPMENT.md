# Development: REQ-0183_TOOL_CALL_LOG_PAGE_RELOCATION

> 日期：2026-11-29
> Requirement：[REQ-0183](../requirement/REQ-0183_TOOL_CALL_LOG_PAGE_RELOCATION.md)
> Plan：[TOOL_CALL_LOG_PAGE_RELOCATION_PLAN](../plan/TOOL_CALL_LOG_PAGE_RELOCATION_PLAN.md)
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0183_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 实现摘要

将 Tools 页「调用日志」Tab 迁出，在「数据状态」分组新增独立页面「工具调用日志」（`/tool-call-logs`）；后端新增分页/筛选/排序的执行日志端点与聚合摘要端点；并按 `docs/rules/UI.md` 一并修复 Tools 页 UI/交互问题（语义色、原生 alert/confirm、英文枚举、伪卡片列表、自造抽屉组件化等）。

## 2. 关键代码改动

| 交付物 | 位置 |
|---|---|
| 分页日志查询 `getToolExecutionsPage`（筛选 status/agentId/toolId/时间、排序、分页、富化 toolName/agentName） | `apps/agents/src/modules/tools/tool-registry.service.ts` |
| 聚合摘要 `getToolExecutionSummary`（totalExecutions/successRate/last24hCount/perTool.lastExecutedAt） | `apps/agents/src/modules/tools/tool-registry.service.ts` |
| `Agent` 模型注入（富化 agentName） | `apps/agents/src/modules/tools/tool-registry.service.ts` |
| Facade 透传 | `apps/agents/src/modules/tools/tool.service.ts` |
| 端点 `GET /tools/executions` + `GET /tools/executions/summary`（保留旧 `history`/`stats` 兼容） | `apps/agents/src/modules/tools/tool.controller.ts` |
| 测试构造参数同步（第 4 个注入项） | `apps/agents/src/modules/tools/tool-registry.service.spec.ts` |
| 分页/摘要 service 方法与类型 | `app/frontend/src/services/toolService.ts` |
| 新页面「工具调用日志」（筛选/排序/分页/四态/语义色/中文标签） | `app/frontend/src/pages/ToolCallLogs.tsx` |
| 路由 `/tool-call-logs` | `app/frontend/src/App.tsx` |
| 导航「数据状态 → 工具调用日志」 | `app/frontend/src/components/Layout.tsx` |
| Tools 页瘦身 + UI 合规（移除日志 Tab、语义色、表格列表、Sheet 抽屉、ConfirmDialog、中文枚举） | `app/frontend/src/pages/Tools.tsx` |

## 3. 验证

- 前端 `pnpm run build`（`tsc` + `vite build`）通过。
- 后端 `pnpm run build:agents`（`nest build agents`）通过。
- 后端 `pnpm exec jest --runInBand apps/agents/src/modules/tools`：6 passed / 1 failed（`meeting-tool-handler.service.spec.ts` 2 个 `save_summary` 用例失败为**预存失败**，与本次改动无关——本次未触碰 meeting-tool-handler 及依赖）。

## 4. 提交

见 session 记录（commit message）。

## 5. 阻塞项 / 待办

- 旧端点 `GET /tools/executions/history` / `stats` 保留兼容，前端不再依赖；`agent-client.service.ts#getToolExecutions` 转发适配器当前无实际调用方，未改。
- `agent_tool_executions` 的 `timestamp/status/resolvedToolId/agentId` 索引如缺失，运维侧按需补充以支撑分页筛选（本次未新增迁移）。
- 参数/结果列为摘要截断 + title 悬浮全文，未做「详情抽屉」展开。
