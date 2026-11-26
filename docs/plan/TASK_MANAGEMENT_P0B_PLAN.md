# Plan: 任务管理 P0B（领取/指派语义 + 动作权限）

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0226 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 优先级 | — |
| 创建日期 | 2026-11-17 |

> 上游：[TASK_MANAGEMENT_AUDIT.md](./TASK_MANAGEMENT_AUDIT.md)（§0.2 / §0.3 复审新增 P0）
> 类型：plan
> 状态：✅ 已确认（2026-11-17 复审 D1/D2/D3 定稿）
> 日期：2026-11-17

## 1. 背景

复审发现任务分发「领取」链路存在功能性 Bug：管理台 `WorkQueue.tsx` 调 `claim(item.id, me)` 不传 `roleTier`，后端 `canClaim()` 对空 tier 恒 false → 必 403；且把人类 id（`me`）当 `executorId`，污染执行者语义（任务执行者应为 agent Bot）。同时动作按钮未按当前用户权限 gate，非 assignee 也见「验收通过/驳回」、非 executor 也见「提交验收」。

产品决策（2026-11-17 复审定稿）：

- **D3**：管理台改「指派执行 Bot」（复用 `listEmployeeBots` 下拉 → `assign`），`claim` 仅留给 agent 主动拉取。
- `executorId` 恒为 agent Bot id。

## 2. 目标

1. 管理台「领取」→「指派执行 Bot」，`executorId` 恒为 Bot id。
2. 后端 `claim` 补 roleTier 强校验，明确仅 agent 侧调用。
3. 动作按钮按当前用户权限 gate：仅 assignee 见「验收通过/驳回」；仅执行者见「提交验收」。

## 3. 执行步骤

1. [ ] 后端 `claim` 补 roleTier 强校验 + 注释明确 agent 侧语义
2. [ ] 前端「领取」→「指派执行 Bot」下拉（复用 `listEmployeeBots`）
3. [ ] 前端动作按钮按 assignee / executor 权限 gate
4. [ ] 测试 + 文档（ENUMS §12 语义澄清）

## 4. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0065 | 领取→指派语义 + roleTier + 权限 gate | [链接](../requirement/REQ-0065_ASSIGN_CLAIM_PERMISSION.md) | draft |

## 5. 关键影响点

- **后端**：work-queue.service（claim/assign）、contracts
- **前端**：WorkQueue.tsx 动作区
- **测试**：work-queue.service.spec

## 6. 风险与依赖

- `claim` 仍被 agent 侧（Rock / connector）调用，改动需全量排查调用点，避免误伤。
- 权限 gate 依赖当前用户上下文（`currentUserId()`），需先梳理前端如何拿当前用户 id 与 assignee / executor 归属。

## 7. 验收标准

- [ ] 管理台不再有「领取」按钮；「指派执行 Bot」可选中 Bot 并调用 assign 成功
- [ ] executorId 不再写入人类 id
- [ ] 非 assignee 看不到「验收通过/驳回」，非 executor 看不到「提交验收」
