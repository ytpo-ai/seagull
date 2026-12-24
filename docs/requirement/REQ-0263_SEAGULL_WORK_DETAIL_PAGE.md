# Requirement: REQ-0263_SEAGULL_WORK_DETAIL_PAGE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0263 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_DETAIL_PAGE_OPTIMIZATION](../plan/WORK_DETAIL_PAGE_OPTIMIZATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-b6154653-15b2-45b0-a66b-6ba3f81a392e |
| 状态 | draft |
| 创建日期 | 2026-12-24 |
| 最后更新 | 2026-12-24 |

## 2. 需求描述

### 2.1 背景

Seagull 工作队列详情页（`WorkQueue.tsx` 的 `TaskDetailModal`）为单栏堆叠展示，抽屉偏窄（`max-w-xl`），状态历史与 agent 上报事件混排，阅读路径不清晰。

### 2.2 目标

1. 详情抽屉加宽到页面 1/2。
2. 详情拆为「基础信息 / 状态跟踪」两个 tab。
3. header 展示「任务编号 + 关闭按钮」。
4. 基础信息：顶部字段网格（ID/编号/负责人/执行Bot/项目/优先级/标签）→ 任务标题 → 任务描述。
5. 状态跟踪：任务状态变化（人/bot 操作｜操作后状态｜时间｜备注），不再展示 agent 上报事件。
6. 任务 ↔ bot 执行会话关联，可跳转会话详情页。

### 2.3 验收条件

- [ ] 抽屉宽为页面 1/2（`max-w-[50vw]`）。
- [ ] 详情内两个 tab（基础信息 / 状态跟踪）可切换。
- [ ] header 显示任务编号（`item.number`）与关闭按钮。
- [ ] 基础信息 tab 顶部字段网格含 ID/编号/负责人/执行Bot/项目/优先级/标签，随后任务标题与描述。
- [ ] 状态跟踪 tab 每行展示「人/bot 操作 + 操作后状态 + 时间」，且不再出现「Agent 工具回传事件」区块。
- [ ] 「执行会话」可跳转 `/agents/:agentId/sessions/:sessionId`（无法直连时至少展示可复制的 sessionId）。
- [ ] `GET /work-queue/:id/sessions` 返回该任务的执行会话。
- [ ] 后端所有 history 写入点均带 `status`；`connector-gateway.toTaskDto` 透出 `number/tags/history`。
- [ ] `pnpm build`（tsc + vite build）通过，关键链路无回归。

## 3. 技术方案摘要

见 [WORK_DETAIL_PAGE_OPTIMIZATION_PLAN §5.1 / §5.2](../plan/WORK_DETAIL_PAGE_OPTIMIZATION_PLAN.md)。

### 影响范围

- **后端**：`app/backend/apps/agents/src/schemas/work-item.schema.ts`、`app/backend/apps/agents/src/modules/work-queue/{work-queue.service.ts,work-queue.controller.ts}`、`app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts`。
- **前端**：`app/frontend/src/pages/WorkQueue.tsx`、`app/frontend/src/services/workQueueService.ts`。
- **数据库**：`work_items.history[].status` 新增字段（旧数据兼容）。
- **API**：新增 `GET /work-queue/:id/sessions`；`toTaskDto` 增字段。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0263_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 会话跳转映射风险见 PLAN-0307 §8。
- 旧 history 无 `status` 的行降级展示。
