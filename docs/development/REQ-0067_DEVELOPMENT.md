# 开发记录：REQ-0067（驳回/阻塞 reason + 执行 Bot 生命周期 UI）

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0067_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

`reject`/`block` 增 reason 字段并沉淀进 history；前端补齐执行 Bot 生命周期 UI（指派/换 Bot/交接/阻塞/解除阻塞）；编辑改 `executorId` 通过「换 Bot/交接」入口实现（不绕过 history）。顺带修复 `assign`/`handoff` 对任务做「同状态换执行者」时被迁移表误拦（pending→pending 非法）的 bug。

## 2. 代码改动点

### Seagull 后端

| 文件 | 改动 |
|---|---|
| `schemas/work-item.schema.ts` | `WorkItemHistoryEntry` 增 `reason` 字段 |
| `modules/work-queue/work-queue.service.ts` | `reject`/`block` 接受 reason；`transition` 允许 `to === item.status`（同状态换执行者）；新增 `notifyExecutor` 预留 |
| `modules/work-queue/work-queue.controller.ts` | 新增 `POST :id/run`；`reject`/`block` body 增 reason |

### Seagull 前端

| 文件 | 改动 |
|---|---|
| `services/workQueueService.ts` | 新增 `run`/`handoff`/`block`/`unblock`；`reject` 增 reason |
| `pages/WorkQueue.tsx` | `BotActionModal`（assign/run/handoff 三态）+ `ReasonModal`（reject/block）+ 行内「换 Bot/交接/阻塞/驳回/解除阻塞」按钮 |

## 3. 验证

- 后端新增「reject/block 携带 reason 写 history」用例，28 测试通过。
- 前端 `tsc --noEmit` 通过。

## 4. 踩坑记录

- `assign`/`handoff` 本质是「只改 executorId 不改状态」，但 `transition` 的迁移表校验 `WORK_ITEM_TRANSITIONS[status].includes(to)` 不含同状态，导致 pending 任务指派报 `Invalid transition`；修复为 `to !== item.status` 时才校验迁移表。

## 5. 关联 Fix

（暂无）
