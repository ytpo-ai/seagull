# Requirement: REQ-0183_TOOL_CALL_LOG_PAGE_RELOCATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0183 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [TOOL_CALL_LOG_PAGE_RELOCATION_PLAN](../plan/TOOL_CALL_LOG_PAGE_RELOCATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-ed30a430-fe19-467e-a89a-95c3ddce88de |
| 状态 | in-progress |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-11-29 |

## 2. 需求描述

### 2.1 背景

Tools 页「调用日志」Tab 承载的是全局工具调用记录，与「工具管理」管理语义不符；且当前实现全量拉取、前端硬编码 `slice(0,20)`，无分页/筛选/排序，列内显示原始 `agentId` 与英文状态枚举。产品文档 `docs/product/ui/MCP_TOOL_CLIENT.md` §9 已将其迁出列为 Deferred 项。

### 2.2 目标

1. 将「调用日志」迁到「数据状态」分组下成为独立页面「工具调用日志」（`/tool-call-logs`）。
2. 后端提供分页/筛选/排序的执行日志查询端点，并富化 `toolName`/`agentName`。
3. 后端提供聚合摘要端点，替代 Tools 页对全量 executions 的依赖。
4. 按 `docs/rules/UI.md` 修复 Tools 页 UI/交互问题。

### 2.3 验收条件

- [ ] 侧边栏「数据状态」分组出现「工具调用日志」入口，点击进入独立页面。
- [ ] 新页支持按状态/Agent/工具/时间范围筛选，按时间排序，服务端分页。
- [ ] 日志列表显示工具 name（回退 id）与 Agent name（回退 id），状态为中文标签 + 语义色，时间为本地可读格式。
- [ ] 新页覆盖 loading / empty（含引导）/ error（重试）/ 403 四态。
- [ ] Tools 页「调用日志」Tab 已移除；统计卡片与工具列表摘要改走 summary 接口，不再加载全量 executions。
- [ ] Tools 页不再使用原生 `alert`/`window.confirm`，状态枚举显示中文标签，颜色走语义色。
- [ ] 前端 lint/build 通过，后端 lint/typecheck/test 通过。

## 3. 技术方案摘要

- **后端**：`tool-registry.service.ts` 新增 `getToolExecutionsPage`（`countDocuments` + `find().skip().limit().sort()`，富化 name）与 `getToolExecutionSummary`（`$group` 聚合 + 24h 计数 + `$max timestamp`）；`tool.controller.ts` 新增 `GET /tools/executions`、`GET /tools/executions/summary`。
- **前端**：新增 `pages/ToolCallLogs.tsx`（参照 `LlmLogs.tsx`），`toolService` 增加分页/摘要方法；`Tools.tsx` 移除日志 Tab 并切换数据源。

### 影响范围

- **后端**：`apps/agents/src/modules/tools/`（registry/service/controller）。
- **前端**：`services/toolService.ts`、`pages/ToolCallLogs.tsx`、`pages/Tools.tsx`、`App.tsx`、`components/Layout.tsx`。
- **数据库**：无新集合。
- **API**：新增 `GET /tools/executions`、`GET /tools/executions/summary`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0183_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 旧端点 `GET /tools/executions/history`/`stats` 保留兼容，前端不再依赖。
- 富化字段查不到时回退 id（符合 UI.md §4.5「仅无 name 时才回退 id」）。
