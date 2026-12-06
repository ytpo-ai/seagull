# Development: REQ-0017_WORK_QUEUE（工作队列）

> 关联 Plan：`docs/plan/SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN.md` · Requirement：`docs/requirement/REQ-0017_WORK_QUEUE.md`
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0017_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 结论

落地工作队列本体（D-030「一个队列、两种条目」），承载多 agent 协作的「义务传递」：

- `work_items` 集合：`requirement`（待规划）/ `task`（可执行），`parentId` 父子关系。
- 状态机：需求 `pending→planning→planned→done`（全部子任务 accepted）；任务 `pending→in-progress→awaiting-review→accepted/rejected→in-progress`。
- 义务字段：`owner`/`history`/`wakeAt`/`wakeEvent`/`acceptedBy`/`projectId`。
- 指派方式：领取(pull)为主 + 强制指派兜底 + 停滞超时重派（S2）；完成 = 验收人接受（D-028）。
- 管理端点 `/work-queue/*` + 前端工作队列页（列表/筛选/新建/领取/验收）。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| 领取原子性 | `findOneAndUpdate` 条件更新（`status=pending` + 无主），防双领竞态（S4） |
| 职级衔接 | 需求由 `manager`/`core_kernel` 领；任务由 `executor`/`manager`/`core_kernel` 领（D-005/D-032） |
| 完成判定 | `awaiting-review` 由命名验收人 `accept` → `accepted`；`reject` → `in-progress`（D-028） |
| 停滞重派 | `sweepStalled` 扫描 `planning`/`in-progress` 超 TTL（或 claim 租约过期）→ 回收 owner 回 `pending` |
| 需求终态 | 全部子任务 `accepted` 后 `recomputeRequirementDone` 把需求置 `done` |

## 3. 实现改动

- `schemas/work-item.schema.ts`：`work_items` 集合（status/owner/history/lease 字段 + 索引）。
- `modules/work-queue/contracts/work-item.types.ts`：状态机 `WORK_ITEM_TRANSITIONS` + `canClaim`/`claimTargetStatus`。
- `modules/work-queue/work-queue.service.ts`：CRUD + claim/assign/handoff/plan/submit/accept/reject/block/unblock/sweepStalled + `listClaimable`。
- `modules/work-queue/work-queue.controller.ts` + `work-queue.module.ts`。
- `app.module.ts`：注册 `WorkQueueModule`。
- 前端：`pages/WorkQueue.tsx` + `services/workQueueService.ts` + `App.tsx`/`Layout.tsx` 路由与导航（Queue）。

## 4. 验证结果

- `work-queue.service.spec.ts` 12 用例通过：create/claim 职级门槛/双领竞态/验收人校验/非法迁移/sweepStalled/listClaimable/claimWithLease（granted/refused/租约回收）。
- `build:agents` + 前端 `tsc && vite build` 编译通过；ESLint 通过。

## 5. 遗留 / 待确认

- 外部 agent 走 HTTP 领取（claim 端点）属 REQ-006，本需求只落领域层领取/指派/验收。
- 项目成员权限校验依赖网关/全局守卫（与 skills 一致），领域层未做 user 级 ACL。
- 运行时冒烟未做：编译 + 单测通过，未对活体 MongoDB 做 `nest start` 端到端验证。
