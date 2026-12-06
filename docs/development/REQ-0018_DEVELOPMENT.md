# Development: REQ-0018_TASK_CLAIM_ENDPOINT（领取端点 + claim 租约）

> 关联 Plan：`docs/plan/SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN.md` · Requirement：`docs/requirement/REQ-0018_TASK_CLAIM_ENDPOINT.md`
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0018_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 结论

落地形态 A 领取任务端点（`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` §2，P0）：

- `GET /v1/connectors/sessions/:id/tasks` → `TaskAcquisition[]`（按 session 绑定 agent 职级拉取可领条目）。
- `POST /v1/connectors/sessions/:id/tasks/:taskId/claim` → `ClaimResult`（granted/refused/waited + lease TTL）。
- claim 租约：`work_items` 新增 `leaseExpiresAt`/`leaseTtlSecs`；过期可被他人回收领取。
- 鉴权：复用 Agent API Key Bearer + session 归属校验（B4）。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| claim 三 outcome | granted（授予 owner+lease）/ refused（他人持有且租约未过期，返回 owner）/ waited（并发冲突退避） |
| 租约 TTL | 默认 1800s（`CLAIM_LEASE_TTL_SECS`） |
| 职级 | 从 session 绑定的 agent role 解析（`resolveRoleTier`），非请求体透传 |
| owner sweep | `sweepStalled` 兼容 `leaseExpiresAt` 过期回收 |

## 3. 实现改动

- `schemas/work-item.schema.ts`：`leaseExpiresAt`/`leaseTtlSecs`。
- `modules/work-queue/contracts/work-item.types.ts`：`ClaimLeaseResult`/`ClaimOutcome`/`ClaimLease`。
- `modules/work-queue/work-queue.service.ts`：`claimWithLease`（granted/refused/waited）+ `sweepStalled` 增强。
- `modules/connectors/contracts/task-acquisition.types.ts` + `task-acquisition.service.ts` + `task-acquisition.controller.ts`。
- `connectors.module.ts`：注册 + 导入 `WorkQueueModule`。

## 4. 验证结果

- `task-acquisition.service.spec.ts` 3 用例通过：listTasks 映射 / claim 返回 lease / session 归属越权抛错。
- `work-queue.service.spec.ts` 新增 claimWithLease 3 用例（granted/refused/租约回收）。
- `build:agents` 编译通过；ESLint 通过。

## 5. 遗留 / 待确认

- 前端无领取体验 UI（`AgentTaskRunner.tsx` 联动未做）。
- `claim_waited` 退避重试由外部工具侧实现（服务端返回语义，不主动重试）。
- 运行时冒烟未做。
