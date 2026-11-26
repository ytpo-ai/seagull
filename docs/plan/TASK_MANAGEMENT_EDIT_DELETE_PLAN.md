# 任务队列「编辑 + 软删除」实施计划

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0222 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 优先级 | — |
| 创建日期 | 2026-11-17 |

> 上游：[TASK_MANAGEMENT_AUDIT.md](./TASK_MANAGEMENT_AUDIT.md)（功能完善度 #2）
> 类型：plan
> 状态：✅ 已确认（2026-11-17 定稿：软删除 + 全部状态可编辑）
> 日期：2026-11-17

## 1. 背景

任务队列列表项当前只有状态流转动作（领取/规划/提交验收/验收通过/驳回/继续）和「详情」，缺少「编辑」和「删除」。需补齐两个高频操作。

## 2. 目标

| # | 目标 | 语义 |
|---|---|---|
| 编辑 | 修改 标题/描述/项目/负责人（assignee） | 全部状态可编辑，不改变状态 |
| 软删除 | 新增 `cancelled` 终态 | 保留历史，默认列表隐藏，可按「已取消」筛选查看 |

## 3. 设计

### 3.1 软删除（cancelled）

- `WorkItemStatus` 新增 `cancelled`（终态，不可再流转）。
- `WorkItemAction` 新增 `cancelled`。
- 状态迁移：`pending/planning/planned/in-progress/awaiting-review/blocked → cancelled`；`done`/`cancelled` 无出边。
- 默认列表排除 `cancelled`（`list()` 无 status 过滤时 `status: { $ne: 'cancelled' }`）；显式 `status=cancelled` 可查看。
- rock 端 `listForEmployee` 默认状态集不含 `cancelled`，软删除任务自动从工作台消失（无需改动）。

### 3.2 编辑（update）

- 可编辑字段：`title`（必填）、`description`、`projectId`、`assignee`（负责人）。
- 不改变 `status`/`executorId`（执行者仍走领取/rock 执行流转）。
- `PATCH /work-queue/:id`，服务端原子更新。

## 4. 影响面

| 层级 | 改动 |
|---|---|
| 后端 schema | `work-item.schema.ts`：加 `cancelled` 状态 + `cancelled` action |
| 后端 types | `work-item.types.ts`：迁移表 + `UpdateWorkItemInput` |
| 后端 service | `work-queue.service.ts`：`update()` + `cancel()` + list 默认排除 cancelled |
| 后端 controller | `PATCH /:id` + `POST /:id/cancel` |
| 前端 service | `workQueueService.ts`：`update()` + `cancel()` + cancelled 状态 |
| 前端 page | `WorkQueue.tsx`：编辑弹窗 + 删除二次确认 + 「已取消」筛选 |
| 测试 | `work-queue.service.spec.ts` 增补用例 |
| 文档 | `ENUMS_AND_STATES.md` §12 补 `cancelled` |

## 5. Requirement 拆解

| ID | 描述 |
|---|---|
| REQ-0063 | 任务队列条目编辑（title/description/project/assignee） |
| REQ-0064 | 任务队列条目软删除（cancelled 状态） |

## 6. 验收标准

- [ ] 编辑保存后列表/详情即时刷新，title/description/project/负责人更新
- [ ] 删除有二次确认；确认后条目从默认列表消失，`status=cancelled` 筛选可见
- [ ] `done`/`cancelled` 不能再被删除或流转
- [ ] 后端 + 前端类型检查、测试通过
