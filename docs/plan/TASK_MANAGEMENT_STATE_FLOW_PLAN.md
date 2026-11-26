# Plan: 任务管理状态机与生命周期（状态收敛 + 创建语义 + reason + 生命周期 UI）

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0227 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 优先级 | — |
| 创建日期 | 2026-11-17 |

> 上游：[TASK_MANAGEMENT_AUDIT.md](./TASK_MANAGEMENT_AUDIT.md)（§0.3 P1）
> 类型：plan
> 状态：✅ 已确认（2026-11-17 复审 D1/D2 定稿）
> 日期：2026-11-17

## 1. 背景

审计 §0.3 遗留 P1：①状态机与真相源漂移（schema 8 态含 planning/planned/blocked、无 continue 态）；②创建选 Bot 即 `in-progress` 但无下发（「假象」）；③换 Bot（run）/ 交接（handoff）/ 阻塞（block）无 UI 入口、编辑不能改 `executorId`；④驳回/阻塞无 reason 沉淀。

产品决策（2026-11-17 复审定稿）：

- **D1**：保留需求 `planning/planned` + `blocked` 旁路，`continue` 为动作；修订 ENUMS §12 消除漂移。
- **D2**：创建选 Bot = 预分配 → `pending`（待执行），移除「创建即 in-progress」假象。

## 2. 目标

1. 状态机对齐（需求 `pending→planning→planned→done`；任务 `pending→in-progress→awaiting-review→done`；`blocked` 旁路；`continue` 动作）。
2. `create()` 指定 Bot → `pending`（预分配），非 `in-progress`。
3. `reject` / `block` 增 reason 字段，历史可读。
4. 前端补 run（换 Bot）/ handoff（交接）/ block（阻塞）UI 入口；编辑支持改 `executorId`。

## 3. 执行步骤

1. [ ] 修订 ENUMS §12（状态机真相源，D1）
2. [ ] 后端 `create()` 预分配 pending + 迁移表统一
3. [ ] 后端 `reject` / `block` 增 reason + `run` / `handoff` 语义梳理
4. [ ] 前端生命周期动作 UI（run/handoff/block/unblock）+ 编辑改 executorId

## 4. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0066 | 状态机收敛 + 创建预分配 pending | [链接](../requirement/REQ-0066_STATE_MACHINE_CREATE.md) | draft |
| REQ-0067 | 驳回/阻塞 reason + 生命周期 UI | [链接](../requirement/REQ-0067_REASON_LIFECYCLE.md) | draft |

## 5. 关键影响点

- **后端 schema / API**：work-item.schema、work-queue.service / controller / contracts
- **前端**：WorkQueue.tsx
- **数据库**：work_items 增 reason 字段（向后兼容）
- **文档**：ENUMS §12

## 6. 风险与依赖

- 状态机改动是破坏性的：`create()` 初始态、迁移表变更会影响存量「in-progress 假象」数据，需评估一次性数据订正脚本。

## 7. 验收标准

- [ ] 需求创建恒 `pending`；任务创建选 Bot 后 `pending`（预分配）
- [ ] 状态迁移表与 ENUMS §12 一致
- [ ] 驳回/阻塞带 reason，历史可读
- [ ] 前端可换 Bot / 交接 / 阻塞；编辑可改 `executorId`
