# Requirement: REQ-0062

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0062 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock 任务执行） |
| 所属 Plan | [TASK_MANAGEMENT_P0_PLAN](../plan/TASK_MANAGEMENT_P0_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | done |
| 创建日期 | 2026-11-16 |

## 2. 需求描述

### 2.1 背景

`rock-tasks/src/index.ts` 的 `runTask()` 先 `assignTask`（云端 run 接口，任务置 `in-progress`），再 `launchSession(...).catch(warn)`——会话拉起失败只记 warn 不抛，任务已 `in-progress` 但真实执行未启动，前端却弹「任务已分配并进入执行中」的成功 toast，员工误以为在执行。

### 2.2 目标

1. `runTask()` 移除对 `launchSession` 的静默吞错，失败向上抛结构化 `RemoteError`（`rockTasks/launchFailed`）。
2. 前端 `TasksSection.submitRun()` 据实显示失败 toast（现有 `!result.ok` 分支已覆盖）。
3. 记录失败原因，便于员工重试。

## 3. 验收条件

- [ ] `launchSession` 失败时 `runTask` 返回失败（非成功 task）
- [ ] 前端显示「执行失败」而非「任务已分配并进入执行中」
- [ ] `rock-tasks` 测试覆盖 launchSession 失败路径（如有可测面）

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `workspace/rock/.../rock-tasks/src/index.ts` | `runTask` 移除 `.catch(warn)`，`launchSession` 失败包装为 `RemoteError('rockTasks/launchFailed')` |
| `workspace/rock/.../rock-tasks/src/client/locales.ts` | 补充 `toast.run.launchFailed` 文案（en/zh） |
| `workspace/rock/.../rock-tasks/src/client/TasksSection.tsx` | 失败 toast 文案区分 launch 失败 |

> 说明：本次只做「不静默」。失败后任务残留 `in-progress` 的问题（需回滚端点）作为后续项跟踪，不在本需求范围。

## 5. Fix 记录

（暂无）
