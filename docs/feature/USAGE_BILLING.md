# 用量与计费（Usage Billing）

## 1. 功能设计

- 目标：为 Agent 模型调用提供可追溯、可查询、可展示的计费能力。
- 数据结构：
  - 原始明细：`agent_messages.tokens` + `agent_messages.cost`
  - 定价来源：`models.dev` + `agent_model_registry.cost` 覆盖
  - 聚合快照：`agent_usage_daily_snapshots`
- 核心逻辑：
  - `ModelService.chat()` 统一补齐 cost。
  - Usage 聚合接口输出概览、趋势、按 Agent/按 Model 排行。
  - 前端 `/usage` 页面提供图表与定价状态面板。

## 2. 相关文档

- 规划文档：`docs/plan/USAGE_BILLING_SYSTEM_PLAN.md`
- 技术文档：`docs/technical/USAGE_BILLING_ARCHITECTURE.MD`
- Guide：`docs/guide/USAGE_BILLING_SYSTEM.MD`
- API 文档：`docs/api/agents-api.md`（Usage 模块章节）

## 3. 需求追溯

| Plan | Requirement | Development | Fix |
|------|-------------|-------------|-----|
| [AGENT_DAILY_COST_BUDGET_PLAN](../plan/AGENT_DAILY_COST_BUDGET_PLAN.md) | [REQ-001 Agent 每日 Cost 额度管控](../requirement/REQ-0001_FULL_CHAIN.md) | — | — |
| [SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN](../plan/SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN.md) | [REQ-002 LLM Proxy 额度 v1 只告警](../requirement/REQ-0014_LLM_PROXY.md) | [开发记录](../development/REQ-0014_DEVELOPMENT.md) | — |
| [SEAGULL_CP_M3_EVENT_INGESTION_PLAN](../plan/SEAGULL_CP_M3_EVENT_INGESTION_PLAN.md) | [REQ-004 llm.usage 事件 → usage 聚合](../requirement/REQ-0016_SDK_EVENT_INGESTION.md) | [开发记录](../development/REQ-0016_DEVELOPMENT.md) | — |
| [SEAGULL_DASHBOARD_OVERVIEW_PLAN](../plan/SEAGULL_DASHBOARD_OVERVIEW_PLAN.md) | [REQ-0155 仪表盘概览（执行任务数 + token 分 bot 排行）](../requirement/REQ-0155_SEAGULL_DASHBOARD_OVERVIEW.md) | [开发记录](../development/REQ-0155_DEVELOPMENT.md) | — |

## 4. 相关代码文件

- 后端：
  - `app/backend/apps/agents/src/modules/models/model-pricing.service.ts`
  - `app/backend/apps/agents/src/modules/models/model.service.ts`
  - `app/backend/apps/agents/src/modules/usage/usage.module.ts`
  - `app/backend/apps/agents/src/modules/usage/usage.controller.ts`
  - `app/backend/apps/agents/src/modules/usage/usage-aggregation.service.ts`
  - `app/backend/apps/agents/src/schemas/model-registry.schema.ts`
  - `app/backend/apps/agents/src/schemas/usage-daily-snapshot.schema.ts`
- 前端：
  - `frontend/src/pages/Usage.tsx`
  - `frontend/src/services/usageService.ts`
  - `frontend/src/App.tsx`
  - `frontend/src/components/Layout.tsx`
