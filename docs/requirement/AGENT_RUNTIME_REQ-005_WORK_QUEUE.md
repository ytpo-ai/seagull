# Requirement: AGENT_RUNTIME_REQ-005_WORK_QUEUE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | AGENT_RUNTIME_REQ-005 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（运行时/协作执行） |
| 所属 Plan | [SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN](../plan/SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

多 agent 协作需要「义务传递」机制：谁欠谁一个活、谁来做、做完没有。现有 inner-message 只负责「告知」，不产生义务；旧 orchestration 已删。D-030 定案新增「工作队列（Work Queue）」承载义务，借鉴 openrig「消息与工作分离」。本需求落地工作队列本体（数据模型 + 状态机 + 指派语义 + 停滞重派），是 M4 全部协作能力的地基。

### 2.2 目标

1. 一个队列、两种条目：`requirement`（待规划）+ `task`（可执行），`1 需求 → 1..N 任务` 父子关系。
2. 状态机：需求 `pending→planning→planned→done`（全部任务 accepted）；任务 `pending→in-progress→awaiting-review→accepted` / `→rejected→in-progress`。
3. 义务字段：`owner`（当前负责者）/ `history`（handoff 历史）/ `wakeAt`/`wakeEvent`（唤醒）。
4. 指派方式：**领取(pull)为主 + 强制指派兜底 + 停滞超时自动重派**（收口 S2「owner 停滞」）。
5. **完成 = 验收人接受（D-028）**：任务/需求由命名验收人（人/测试/HR）`accept` 才算完成，非 agent 自报。
6. 权限：需求/任务提交与验收按 project 成员设计（D-029，面向团队）。

### 2.3 验收条件

- [ ] `work_items` 集合可 CRUD（需求/任务两种条目，含 `parentId` 父子关系）。
- [ ] 状态机合法迁移：非法迁移被拒绝（如 `pending` 直接跳 `accepted`、需求未规划直接 done）。
- [ ] 领取：符合职级条件的 agent 可领取（经理层领需求、执行层领任务）；已领取条目不可被他人重复领取（竞态断言）。
- [ ] 强制指派：人/HR 可覆盖 owner（`handoff` 写 history）。
- [ ] 停滞重派：owner 停滞超 TTL → 自动重派或告警（S2）。
- [ ] 完成 = 验收人接受：`awaiting-review` 由 `acceptedBy` 验收人 `accept` → `accepted`；`reject` → `in-progress`。
- [ ] 前端：工作队列页可列出需求/任务、领取/指派/验收。
- [ ] 敌意 QA：并发双领、重复 accept、越权指派被拒。
- [ ] 相关测试通过；`AGENT_RUNTIME` 追溯表登记；roadmap §5 M4 状态更新。

## 3. 技术方案摘要

- **类型**：`modules/work-queue/contracts/work-item.types.ts`（`WorkItem` / `WorkItemStatus` / `history` 动作类型，对齐 [`WORK_QUEUE.MD`](../technical/WORK_QUEUE.MD) §3/§4）。
- **schema**：`schemas/work-item.schema.ts`（`collection: 'work_items'`，字段 `type`/`parentId`/`title`/`description`/`status`/`owner`/`history`/`wakeAt`/`wakeEvent`/`planId`/`acceptedBy`/`projectId`）。
- **service**：`modules/work-queue/work-queue.service.ts`（CRUD + `claim`/`assign`/`handoff`/`wake`/`accept`/`reject`/`sweepStalled`；领取/验收用 `findOneAndUpdate` 条件更新防竞态）。
- **controller**：`modules/work-queue/work-queue.controller.ts`（管理端点，project 成员权限校验）。
- **职级衔接**：复用 M2 的 `resolveRoleTier`（经理层领需求、执行层领任务、`intern` 领一次性任务）。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/work-queue/`（新增）+ `schemas/work-item.schema.ts`。
- **前端**：`app/frontend/src/pages/` 新增工作队列页 + `services/workQueueService.ts`。
- **数据库**：新增 `work_items` 集合（索引：`status`/`owner`/`parentId`/`projectId`）。
- **API**：`GET/POST/PATCH /work-queue/*`（管理端点）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/AGENT_RUNTIME_REQ-005_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **约束**：D-028（完成=验收人接受）/ D-029（面向团队）/ D-030（一个队列两种条目）/ S2（owner 停滞重派）/ S4（双领/重复验收竞态）。
- **边界**：外部 agent 如何「领取」走 HTTP claim 端点属 M4b REQ-006；本需求只落队列本体（领域层领取/指派/验收）。
- **依赖**：M3（事件回流，供后续评价触发）；复用 M2（`resolveRoleTier`、`agent_api_keys` 鉴权）。
