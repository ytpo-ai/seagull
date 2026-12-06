# Requirement: REQ-0071

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0071 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock 任务执行） |
| 所属 Plan | [TASK_MANAGEMENT_ENHANCEMENT_PLAN](../plan/TASK_MANAGEMENT_ENHANCEMENT_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 创建日期 | 2026-11-17 |

## 2. 需求描述

### 2.1 背景

Rock 点「执行」后无进度/轮数/当前步骤实时展示，只能手动点「记录」看 tool 调用，无「执行中」实时心跳视图。

### 2.2 目标

1. Rock 执行过程实时可观测：进度 / 轮数 / 当前步骤心跳视图。

## 3. 验收条件

- [ ] Rock 执行中可见实时进度 / 轮数 / 当前步骤

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `workspace/rock/.../rock-tasks/src/client/` | 订阅 connector 事件（step.*/run.complete）渲染实时进度 |

## 5. Fix 记录

（暂无）
