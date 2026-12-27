# Requirement: REQ-0275_sweepStalled 自动重派上限

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0275 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [SWEEP_STALLED_RETRY_CAP_PLAN](../plan/SWEEP_STALLED_RETRY_CAP_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-eae7fdc5-f1de-4099-a654-30bd5ffb0746 |
| 状态 | draft |
| 创建日期 | 2026-12-27 |
| 最后更新 | 2026-12-27 |

## 2. 需求描述

### 2.1 背景

云端 `work-queue.service.sweepStalled()`（「停滞超时自动重派 S2」）扫描所有卡在 `in-progress` 且 `updatedAt` 超过 TTL（默认 30 分钟）的任务，**无条件**回收为 `pending`（`executorId=null`），随后 Rock 重新派发。

执行 bot 会话失败（如 bot B0008 在 opencode 中的会话 `fetch failed`）后，bot 无法回报完成 → 任务滞留 `in-progress` → 被回收 → 重新派发 → 再失败 → 循环。REQ-0272 Rock 端开发任务因此被重复派发了 4 次。

### 2.2 目标

把 `sweepStalled` 的自动重派限制为**最多 1 次**（首次失败后自动重派 1 次，共 2 次尝试）；重试后仍停滞的任务标记阻塞（`isBlocked=true` + `blockReason`）停止自动重派、等人工处理。

### 2.3 验收条件

- [ ] `WorkItem` 新增 `autoRetryCount` 字段，默认 0，旧数据读取按 0 处理。
- [ ] `sweepStalled()` 对 `autoRetryCount < 1` 的停滞任务：回收为 `pending` + `executorId=null` + `autoRetryCount+1`（history action `stalled-reassign`）。
- [ ] `sweepStalled()` 对 `autoRetryCount >= 1` 的停滞任务：**不再回收**，改为 `isBlocked=true` + `blockReason`（history action `blocked`，`source=system`）。
- [ ] 阻塞后的任务不会再进入 Rock 派发/拉会话候选（Rock 已按 `isBlocked !== true` 过滤）。
- [ ] `work-queue.service.spec.ts` 覆盖「首次停滞重派」与「重试后阻塞」两条路径。

## 3. 技术方案摘要

改动集中在 Seagull 后端 `work-queue` 模块，不涉及 Rock 代码（Rock 侧 `orchestration.ts` 的 `tasksAwaitingDispatch` / `tasksAwaitingLaunch` 已按 `isBlocked !== true` 过滤，阻塞后自然不再派发）。

### 3.1 `app/backend/apps/agents/src/schemas/work-item.schema.ts`

`WorkItem` 类新增字段：

```ts
/** sweepStalled 已自动重派次数（S2 兜底重试上限，见 REQ-0275）。 */
@Prop({ default: 0 })
autoRetryCount?: number;
```

### 3.2 `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts`

新增常量 `const MAX_STALL_RETRIES = 1;`，重写 `sweepStalled(ttlMs = 30 * 60 * 1000)`：

- 查询条件不变：`status === 'in-progress'`、`isBlocked !== true`、`updatedAt < cutoff`。
- 遍历停滞条目，`const retried = Number(item.autoRetryCount ?? 0)`：
  - **`retried < MAX_STALL_RETRIES`（首次停滞 → 重派）**：
    `findOneAndUpdate({ id, status:'in-progress', updatedAt:{$lt:cutoff} }, { $set:{ status:'pending', executorId:null, autoRetryCount: retried+1 }, $push:{ history:{ action:'stalled-reassign', ..., status:'pending' } } })`。
  - **`retried >= MAX_STALL_RETRIES`（重试后仍停滞 → 阻塞）**：
    `findOneAndUpdate({ id, status:'in-progress', updatedAt:{$lt:cutoff} }, { $set:{ isBlocked:true, blockReason:'自动重派 1 次后仍停滞，已阻塞等人工处理' }, $push:{ history:{ action:'blocked', source:'system', actorType:'system', actorId:'', status:'in-progress' } } })`。
- 返回值保持「本次重派条数」（`reassigned`），阻塞为副作用。

### 3.3 `app/backend/apps/agents/src/modules/work-queue/work-queue.service.spec.ts`

- 更新既有 `sweepStalled 重派停滞的 in-progress 条目（S2）`：补断言 `autoRetryCount` 置 1。
- 新增用例：`autoRetryCount=1` 的停滞条目 → `isBlocked=true` + `blockReason` 非空、`status` 保持 `in-progress`、不置 `pending`。

### 影响范围

- **后端**：`work-queue.service.sweepStalled` + `work-item.schema.ts`。
- **前端**：无。
- **数据库**：`work_items` 新增 `autoRetryCount`（默认 0，无迁移）。
- **API**：无新增/变更；`POST /work-queue/sweep/stalled` 返回语义不变。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0275_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 阻塞路径复用 `blocked` history action（`source=system`），不新增 `WorkItemAction`。
- `autoRetryCount` 单调递增、不自动复位：人工 `unblock` 后若再次停滞会直接再阻塞；如需「unblock 后重新获得 1 次重试」，可后续在 `unblock()` 的 `$set` 追加 `autoRetryCount: 0`（本次不做，保持最小改动）。
- 本需求与 REQ-0272（Rock 派发本地化 + in-progress 延迟）互补：REQ-0272 解决「会话拉起失败卡 in-progress」，本需求解决「执行失败后云端兜底重派的上限」。
