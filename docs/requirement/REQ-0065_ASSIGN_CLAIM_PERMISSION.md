# Requirement: REQ-0065

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0065 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（任务队列） |
| 所属 Plan | [TASK_MANAGEMENT_P0B_PLAN](../plan/TASK_MANAGEMENT_P0B_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 创建日期 | 2026-11-17 |

## 2. 需求描述

### 2.1 背景

管理台「领取」按钮调 `claim(item.id, me)`：不传 `roleTier` → 后端 `canClaim()` 恒 403；把人类 id 当 `executorId`（语义应为 agent Bot）。动作按钮也未按权限 gate。

### 2.2 目标

1. 管理台「领取」→「指派执行 Bot」（复用 `listEmployeeBots` 下拉 → `assign(id, botId, by)`）。
2. `executorId` 恒为 agent Bot id。
3. 后端 `claim` 补 roleTier 强校验，明确仅 agent 侧调用。
4. 动作按钮按权限 gate：仅 assignee 见「验收通过/驳回」；仅执行者见「提交验收」。

## 3. 验收条件

- [ ] 管理台无「领取」按钮；「指派执行 Bot」可选中 Bot 并 assign 成功
- [ ] `executorId` 不再写入人类 id
- [ ] `claim` 缺 roleTier 时返回明确错误（仅 agent 侧路径）

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/backend/.../work-queue/work-queue.service.ts` | `claim` roleTier 强校验 + 注释明确 agent 侧 |
| `app/backend/.../work-queue/work-queue.controller.ts` | claim body 校验 |
| `app/frontend/src/pages/WorkQueue.tsx` | 「领取」→「指派执行 Bot」下拉；动作按权限 gate |

## 5. Fix 记录

（暂无）
