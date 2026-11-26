# 任务管理 P0 优化实施计划（字段重命名 + 状态机/权限修正）

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0221 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) / [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 优先级 | — |
| 创建日期 | 2026-11-17 |

> 上游：[TASK_MANAGEMENT_AUDIT.md](./TASK_MANAGEMENT_AUDIT.md)（审查结论）
> 类型：plan（P0）
> 状态：✅ 已确认（2026-11-16 定稿：无独立「验收人」角色，负责人 + 执行 Bot 两角色）
> 日期：2026-11-16

## 1. 背景

审查发现任务管理模块的核心问题不是「功能不够」，而是「负责人 / 执行 Bot」两个角色的**字段命名错位**：`acceptedBy` 语义是「负责人」却叫「验收人」、`owner` 语义是「执行 Bot」却叫「归属者」，导致文案、权限、流程对不上；另有两处明确 Bug（需求类型可被推进 `in-progress` 卡死、Rock 执行失败被静默吞掉）。

P0 只做「语义与可靠性」三件事，不做 UI 重写（P2）。

## 2. 目标

| # | 目标 | 性质 |
|---|---|---|
| P0-1 | 字段重命名 + 语义统一 + 执行 Bot 补展示 | 破坏性重命名（无行为变化） |
| P0-2 | 修 `create()` 类型漏洞：需求不能分配执行 Bot / 不能进 `in-progress` | Bug 修复 |
| P0-3 | Rock 执行失败不可静默：`launchSession` 失败须上报 | 可靠性修复 |

## 3. 字段重命名映射（最终定稿）

| 旧字段 | 新字段 | 语义 | 说明 |
|---|---|---|---|
| `acceptedBy` | `assignee` | 负责人（人类员工，负责 + 验收） | 去掉「验收人」措辞 |
| `owner` | `executorId` | 执行者（task=agent Bot，requirement=规划席位） | 去掉「归属者」歧义 |

> 说明：`executorId` 相对审查文档建议的 `executorBotId` 去掉 `Bot`，因为该字段对需求类型存的是「规划席位」而非 Bot，`executorId` 更准确。

内部命名同步：

- `WorkQueueService.assertAcceptor()` → `assertAssignee()`
- 相关注释/报错文案 `Only acceptor` → `Only assignee`
- `accept` / `reject` / `resolution: accepted|rejected` 保留（「负责人验收」动作，非「验收人」角色）

## 4. 影响面清单（完整）

### 4.1 后端 `app/backend/apps/agents/src/`

| 文件 | 改动 |
|---|---|
| `schemas/work-item.schema.ts` | `owner`→`executorId`、`acceptedBy`→`assignee`（含注释） |
| `modules/work-queue/contracts/work-item.types.ts` | `CreateWorkItemInput`/`ListWorkItemsFilter`/`ClaimContext` 字段重命名 |
| `modules/work-queue/work-queue.service.ts` | create/list/claim/assign/run/handoff/sweepStalled/listForEmployee/assertAcceptor 全量重命名 |
| `modules/work-queue/work-queue.controller.ts` | `@Query('owner')`→`executorId`、claim/assign body 字段 |
| `modules/connectors/gateway/connector-gateway.service.ts` | `toTaskDto` 输出 `owner`→`executorId`、`acceptedBy`→`assignee` |
| `modules/work-queue/work-queue.service.spec.ts` | 测试 fixture/断言重命名 |

### 4.2 前端 `app/frontend/src/`

| 文件 | 改动 |
|---|---|
| `services/workQueueService.ts` | `WorkItem`/create/list/claim/assign 字段重命名 |
| `pages/WorkQueue.tsx` | `acceptedBy`→`assignee` 本地态与引用；create payload `owner`→`executorId`；**列表/详情补「执行者」展示**（用 `agentService.getAgents()` 建 bot 名映射） |

### 4.3 Rock `workspace/rock/packages/rock/rock-tasks/src/`

| 文件 | 改动 |
|---|---|
| `tasks.ts` | projection `owner`→`executorId`、`acceptedBy`→`assignee` |
| `types.ts` | `TaskSummary` 字段重命名 |
| `client/TasksSection.tsx` | `task.owner`→`task.executorId` |
| `client/OverviewSection.tsx` | `task.owner`→`task.executorId` |
| `tests/rock-tasks.spec.ts` | fixture 重命名 |

## 5. 状态机 / 权限改动

- **P0-1**：纯重命名，状态机与权限行为不变；`accept`/`reject` 权限仍由「负责人」（`assignee`）承担（`assertAssignee` 校验）。
- **P0-2**：`create()` 增加类型守卫——`type === 'requirement'` 时忽略/拒绝 `executorId`，初始状态恒为 `pending`；前端向导对需求隐藏「任务分配」步骤。
- **P0-3**：`runTask` 移除 `launchSession().catch(warn)`，失败向上抛 `RemoteError`，前端据实显示失败。

## 6. Requirement 拆解

| ID | 描述 | 关联目标 |
|---|---|---|
| REQ-0060 | 字段重命名（assignee / executorId）+ 执行 Bot 补展示 | P0-1 |
| REQ-0061 | create() 需求类型守卫 | P0-2 |
| REQ-0062 | Rock 执行失败不静默 | P0-3 |

## 7. 风险

- `owner` 是高频词，重命名需 grep 穷尽（已按后端/前端/rock 三处全量排查），漏改会在 typecheck/test 暴露。
- 存量 `owner`/`acceptedBy` 数据需展示层兼容（旧数据字段名不回填；因是自用系统且字段已存在，DB 无破坏性迁移，仅代码层重命名——需确认是否有存量数据，若有则需一次性数据迁移脚本）。
- rock 端改动需遵守 `workspace/rock/docs/rules/UI.md` 与 locale-owned copy 约定（本次仅字段名，无文案改动）。

## 8. 验收标准

- [ ] 后端 schema/DTO/service/controller/gateway 无 `acceptedBy`/`owner` 残留（`assignee`/`executorId` 就位）
- [ ] 前端/rock projection 字段一致，`work-queue.service.spec.ts`、`rock-tasks.spec.ts` 通过
- [ ] 需求创建无法带执行 Bot、恒为 `pending`
- [ ] Rock `runTask` 在 `launchSession` 失败时返回失败（非成功 toast）
- [ ] `pnpm run typecheck`（后端）与前端 build、rock 测试通过
