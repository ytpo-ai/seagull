# Requirement: REQ-0230_AGENT_SESSION_DETAIL_REDESIGN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0230 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md) |
| 所属 Plan | [AGENT_SESSION_DETAIL_REDESIGN_PLAN](../plan/AGENT_SESSION_DETAIL_REDESIGN_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | B0005（lead） |
| Agent Session | （待 agent-session-recording 记录） |
| 关联 Commit | `99372b2c docs(plan): PLAN-0297 Agent Session 详情重构 plan + requirement + UI 文档` |
| 状态 | draft |
| 创建日期 | 2026-12-13 |
| 最后更新 | 2026-12-13 |

## 2. 需求描述

### 2.1 背景

Agent 详情页 Session 详情当前是「消息卡片堆叠」（`SessionDrawer.tsx`），信息噪声大、无「轮次/步骤」心智、无耗时观测视角。对齐 DSH 会话页三 Tab 信息架构，面向「回看 session 历史」的只读场景。

### 2.2 目标

将 Session 详情重构为「对话 / 轨迹 / 统计」三 Tab 视图 + 顶部汇总条，并支持「右侧抽屉（默认）/ 独立全屏页」双形态；纯前端派生，后端零改动。

### 2.3 验收条件

- [ ] 对话 Tab：每轮「用户输入 + 折叠过程 + 轮次回复」，无输入框；折叠符合「执行中展开、落定折叠」，可手动展开。
- [ ] 轨迹 Tab：顶部概览图按耗时画块（缺计时显示「无计时数据」），下方台账按 turn/step 排列，工具调用可展开参数/结果。
- [ ] 统计 Tab：轮次/步骤两级，展示 上下文/输出/缓存命中%/工具用时/总用时；缓存命中=百分数，缺字段标 `—`。
- [ ] 汇总条：无「状态/类型」，含 总轮次/总步骤/工具调用次数/总 token/缓存命中%/总费用。
- [ ] 抽屉默认打开；「全屏打开」跳 `/agents/:agentId/sessions/:sessionId`，独立页可深链访问。
- [ ] 四态覆盖（loading/empty/error/无权限）+ 语义色 + `tabular-nums` + 千分位（`docs/rules/UI.md`）。
- [ ] `npm run lint` 与 `npm run build` 通过（前端）。

## 3. 技术方案摘要

- 纯前端派生：新增 `session/derive.ts`（`deriveSessionTurns` / `deriveSessionSummary` / `cacheHitPercent`），复用 `GET /agents/runtime/sessions/:id` 已返回的 `messages + parts`。
- 三个新 Tab 组件 + 共享面板 `SessionDetailPanel` + 独立页 `SessionDetailPage`（新路由）。
- 详见 [plan 文件级指导](../plan/AGENT_SESSION_DETAIL_REDESIGN_PLAN.md#5-文件级实施指导) 与 [UI 描述](../product/ui/AGENT_SESSION_DETAIL.md)。

### 影响范围

- **后端**：无
- **前端**：`SessionDrawer.tsx` / `useSessionState.ts` / `App.tsx` / `agent-detail/index.ts` 修改；新增 `session/derive.ts`、`ConversationView`、`TrajectoryView`、`StatsView`、`SessionDetailPanel`、`pages/SessionDetailPage.tsx`
- **数据库**：无
- **API**：无新增（复用 `GET /agents/runtime/sessions/:id`）

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0230_DEVELOPMENT.md) | 已创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 风险：大 session 前端派生计算量（先全量 `useMemo`，性能不达标再分页）；seagull 暂缺 TTFT/解码拆分，统计「总用时组合条」v1 只画「工具/其余」两段。
- UI 设计文档：`docs/product/ui/AGENT_SESSION_DETAIL.md`（用户持续优化中）。
