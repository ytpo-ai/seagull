# Development: REQ-0155_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0155_DEVELOPMENT |
| 关联 Requirement | [REQ-0155](../requirement/REQ-0155_SEAGULL_DASHBOARD_OVERVIEW.md) |
| 所属 Feature | [USAGE_BILLING](../feature/USAGE_BILLING.md)（token）· [WORK_QUEUE](../feature/WORK_QUEUE.md) / [CONNECTOR](../feature/CONNECTOR.md)（执行任务） |
| 所属 Plan | [SEAGULL_DASHBOARD_OVERVIEW_PLAN](../plan/SEAGULL_DASHBOARD_OVERVIEW_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-7f5dbfef-d9ab-4656-94a6-9e5a6486b792 |
| 开发日期 | 2026-11-27 |
| 状态 | 已完成 |

## 2. 实现摘要

为 Seagull 仪表盘（现已更名「概览」）补齐运营指标：顶部 bot/项目/执行中任务三卡、今日/本周/本月总览（执行任务数 + token 消耗）、分 bot 排行榜（任务榜 + Token 榜，本月/本周/今日三档切换 + 横向柱图）。

- 后端新增 `dashboard` 模块，聚合 `connector_sessions` + `work_items`（执行任务数）与 `llm_logs`（token），按 Asia/Shanghai 分桶。
- 前端重写 `Dashboard.tsx` 并新增 `dashboardService.ts`；侧边栏将「仪表板」升级为一级菜单「概览」。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/dashboard/dashboard.service.ts` | 新增：时间桶边界（Asia/Shanghai）+ 任务数/token 聚合 + bot 名解析 + 排序/去噪 |
| `app/backend/apps/agents/src/modules/dashboard/dashboard.controller.ts` | 新增：`GET /dashboard/overview` |
| `app/backend/apps/agents/src/modules/dashboard/dashboard.module.ts` | 新增：注册 ConnectorSession / WorkItem / LlmLog / Agent 模型 |
| `app/backend/apps/agents/src/modules/dashboard/dashboard.service.spec.ts` | 新增：时间桶边界 + 聚合/排序/去重口径 5 例 |
| `app/backend/apps/agents/src/app.module.ts` | `AgentsAppModule` 注册 `DashboardModule` |
| `app/backend/apps/gateway/src/gateway-proxy.service.ts` | `resolveTarget` 增加 `/api/dashboard` → agents 服务 |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/services/dashboardService.ts` | 新增：`getOverview()` 与类型定义 |
| `app/frontend/src/pages/Dashboard.tsx` | 重写：三统计卡 + 今日/本周/本月总览 + 任务/Token 双排行榜（周期切换 + 横向柱图）；标题「概览」 |
| `app/frontend/src/components/Layout.tsx` | 「仪表板」移出「数据状态」分组，升级为一级菜单「概览」 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 无 | 只读聚合，未新增/修改集合或字段 |

## 4. 验证结果

- [x] 单元测试通过：`dashboard.service.spec.ts` 5/5
- [x] Lint / TypeCheck 通过：后端改动文件 eslint 0 error；前端 `tsc --noEmit` 通过
- [x] 构建通过：`nest build agents` / `nest build gateway` / `vite build`
- 验证说明：聚合 pipeline 已对真实 Mongo 数据跑通（sessions/tokens/names/去重均正确返回）；零 token 噪声（测试/部署 bot）已按「本月任务或 token 均 >0」过滤。

## 5. 踩坑记录

- `llm_logs` 中个别 `agentBotId` 为「botId-sessionId」拼接的脏值，且存在 `bot-test-*` / `bot-deploy-*` 的 0-token 记录 → 聚合后按「本月任务或 token 均 >0」过滤，避免榜单噪声。
- `connector_sessions` 有 stuck active、`agent_runs` 有 stuck running → 「执行中任务数」暂按 `work_items(in-progress) + connector_sessions(active)` 直算，未做心跳超时判活（留后续）。
- `gateway-proxy.service.spec.ts` 中 `routes issue-redirect-token to life-script backend` 为**既有失败**（`/api/auth/issue-redirect-token` 仍走 legacy），与本次无关，未处理。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
