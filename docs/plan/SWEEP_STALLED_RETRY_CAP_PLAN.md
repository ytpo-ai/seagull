# Plan: SWEEP_STALLED_RETRY_CAP_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0311 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-eae7fdc5-f1de-4099-a654-30bd5ffb0746 |
| 状态 | draft |
| 优先级 | high |
| 创建日期 | 2026-12-27 |

## 2. 背景

云端 `work-queue.service.sweepStalled()`（「停滞超时自动重派 S2」，TTL 默认 30 分钟）对卡在 `in-progress` 且 `updatedAt` 超时的任务**无条件**回收为 `pending`（`executorId=null`），没有重试上限。

执行 bot 会话失败（如 opencode `fetch failed`）后不回报完成 → 任务滞留 `in-progress` → 被 `sweepStalled` 回收 → Rock 重新派发 → 再失败 → 再回收，形成无限循环。REQ-0272 Rock 端开发任务因此被重复派发 4 次。

## 3. 目标

把 `sweepStalled` 的自动重派限制为**最多 1 次**；重试后仍停滞的任务标记阻塞（`isBlocked`）停止自动重派、等人工处理，避免同一任务被无限重复派发。

## 4. 执行步骤

1. [ ] `WorkItem` schema 新增 `autoRetryCount`（默认 0）。
2. [ ] 改造 `sweepStalled()`：`autoRetryCount < 1` → 回收重派并 +1；`autoRetryCount >= 1` → 标记阻塞。
3. [ ] 更新 `sweepStalled` 单测（首次停滞重派 + 重试后阻塞）。
4. [ ] 更新 `docs/plan/_INDEX.md`、`docs/requirement/_INDEX.md` 与 dailylog。

## 5. 文件级实施指导

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/apps/agents/src/schemas/work-item.schema.ts` | `WorkItem` 新增 `autoRetryCount?: number`，`@Prop({ default: 0 })` | 默认 0；旧文档该字段缺失时读取为 `undefined`，按 0 处理 | 编译通过；不破坏旧数据 |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | 重写 `sweepStalled()`：按 `autoRetryCount` 分流「重派」/「阻塞」 | 常量 `MAX_STALL_RETRIES = 1`；重派路径 `$set:{ status:'pending', executorId:null, autoRetryCount: n+1 }`；阻塞路径 `$set:{ isBlocked:true, blockReason }`（`source='system'`） | 首次停滞→`pending` 且 `autoRetryCount=1`；二次停滞→`isBlocked=true` 且不再 `pending` |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.spec.ts` | 更新既有 `sweepStalled` 用例 + 新增「已重试过→阻塞」用例 | mock `autoRetryCount` 取值 | 断言重派计数与 block 字段 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0275 | sweepStalled 自动重派上限（重试 1 次后阻塞） | [链接](../requirement/REQ-0275_SWEEP_STALLED_RETRY_CAP.md) | draft |

## 7. 关键影响点

- **后端**：`work-queue.service.sweepStalled` 行为变更。
- **前端**：无（`isBlocked`/`blockReason` 已有展示）。
- **数据库**：`work_items` 新增 `autoRetryCount` 字段（Mongoose 默认 0，向后兼容）。
- **API**：无新增/变更（`POST /work-queue/sweep/stalled` 返回「本次重派条数」语义不变）。
- **文档**：requirement/plan `_INDEX` + dailylog。

## 8. 风险与依赖

- `autoRetryCount` 单调递增、不自动复位：人工 `unblock` 后若再次停滞会直接再阻塞（可后续在 `unblock()` 复位，见备注）。
- `sweepStalled` 由外部定时触发（TTL 默认 30min）；本方案只改服务方法内逻辑，不改触发时机。

## 9. 备注

- 阻塞路径复用 `blocked` history action（`source='system'`）与 `blockReason`，不新增 action。
- 如需「人工 unblock 后重新获得 1 次重试」，可后续在 `unblock()` 追加 `autoRetryCount: 0`（本次不做，保持最小改动）。
