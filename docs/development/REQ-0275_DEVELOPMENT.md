# Development: REQ-0275_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0275_DEVELOPMENT |
| 关联 Requirement | [REQ-0275](../requirement/REQ-0275_SWEEP_STALLED_RETRY_CAP.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [SWEEP_STALLED_RETRY_CAP_PLAN](../plan/SWEEP_STALLED_RETRY_CAP_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d4843dc82ffeu07LNMZ4E3r7yx |
| 开发日期 | 2026-12-27 |
| 状态 | 已完成 |

## 2. 实现摘要

给 `sweepStalled()` 增加自动重派上限（`MAX_STALL_RETRIES = 1`）：

- `WorkItem` schema 新增 `autoRetryCount`（`@Prop({ default: 0 })`），旧数据缺省按 0 处理。
- 停滞任务 `autoRetryCount < 1`：回收为 `pending` + `executorId=null` + `autoRetryCount+1`，history `stalled-reassign`。
- 停滞任务 `autoRetryCount >= 1`：不再回收，改为 `isBlocked=true` + `blockReason`，history `blocked`（`source=system` / `actorType=system` / `actorId=''`，`status` 保持 `in-progress`）；返回值仍为本次重派条数（阻塞为副作用）。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/schemas/work-item.schema.ts` | `WorkItem` 新增 `autoRetryCount?: number`（默认 0） |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | 新增常量 `MAX_STALL_RETRIES = 1`；重写 `sweepStalled()` 按 `autoRetryCount` 分流「重派 / 阻塞」 |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.spec.ts` | 更新首次停滞重派用例（断言 `autoRetryCount=1`、`pending`、`executorId=null`）；新增「已重派过 → 标记阻塞」用例 |

### 前端

| 文件 | 改动说明 |
|------|----------|
| — | 无（`isBlocked` / `blockReason` 已有展示） |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `work_items.autoRetryCount` | 新增字段，`@Prop({ default: 0 })`，向后兼容旧数据（缺失读取按 0 处理） |

## 4. 验证结果

- [x] 单元测试通过
- [x] Lint / TypeCheck 通过
- [x] 功能验证通过（单测覆盖）
- 验证说明：
  - `npx jest apps/agents/src/modules/work-queue/work-queue.service.spec.ts --runInBand`：1 套件 / 57 用例全绿。
  - 新增用例覆盖：`autoRetryCount=0` 首次停滞 → 重派 `pending` + `autoRetryCount=1` + history `stalled-reassign`；`autoRetryCount=1` 再次停滞 → `isBlocked=true`、`blockReason` 非空、不置 `pending`、history `blocked`（`source=system`、`status=in-progress`）、返回重派数 0。
  - `npx eslint` 三个改动文件无告警；`npx tsc --noEmit -p tsconfig.json` 仅余既有无关 `mcp-client.controller.ts` TS4053。
  - Rock 侧无需改动：`tasksAwaitingDispatch` / `tasksAwaitingLaunch` 已按 `isBlocked !== true` 过滤，阻塞后不再进入派发/拉会话候选。

## 5. 踩坑记录

- worktree 为独立目录，需在 `app/backend` 下执行 `pnpm install` 后运行单测。
- 阻塞路径复用既有 `blocked` history action，不新增 `WorkItemAction`；`autoRetryCount` 单调递增不自动复位，`unblock()` 复位留待后续（保持最小改动）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
