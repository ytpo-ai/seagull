# Requirement: REQ-0069

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0069 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock 任务执行） |
| 所属 Plan | [TASK_MANAGEMENT_UI_REWRITE_PLAN](../plan/TASK_MANAGEMENT_UI_REWRITE_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 创建日期 | 2026-11-17 |

## 2. 需求描述

### 2.1 背景

Rock `OverviewSection` 缺 loading/error；bot 名/状态未本地化；工作记录只覆盖 tool 两类；缺「提交验收/继续」动作（两端闭环断裂）。

### 2.2 目标

1. `OverviewSection` 补 loading/error。
2. bot 名/状态本地化；修工作记录 loading 文案错用。
3. 工作记录事件丰富（`llm.usage` / `step.*` / `run.complete`）+ 结构化渲染。
4. 补「提交验收/继续」动作（或明确跳转提示）。

## 3. 验收条件

- [ ] OverviewSection 有 loading/error
- [ ] bot 名/状态本地化
- [ ] 工作记录覆盖全事件类型
- [ ] 员工可在 Rock 提交验收/继续

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `workspace/rock/.../rock-tasks/src/client/OverviewSection.tsx` | loading/error + 本地化 |
| `workspace/rock/.../rock-tasks/src/client/TasksSection.tsx` | 动作 + 事件渲染 + loading 文案 |
| `workspace/rock/.../rock-tasks/src/work-records.ts` | 事件覆盖 |
| `workspace/rock/.../rock-tasks/src/client/locales.ts` | 文案 |

## 5. Fix 记录

（暂无）
