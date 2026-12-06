# Requirement: REQ-0059

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0059 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（rock 工作记录） |
| 所属 Plan | [TASK_QUEUE_INTERACTION_EVENT_PLAN](../plan/TASK_QUEUE_INTERACTION_EVENT_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-progress |
| 创建日期 | 2026-11-16 |

## 2. 需求描述

### 2.1 背景

rock（员工工作台）本地调度 agent 工具执行任务，但目前只有 `gateway-reporter` 的临时 JSONL 上报缓冲（flush 成功后清空），没有按任务持久化的 agent tool 工作记录，员工无法在本地回看任务执行过程。

### 2.2 目标

1. rock 本地持久化 agent tool 工作记录（`tool.call/tool.result` 等，按 session/task 索引，不被上报 flush 清空）。
2. rock 任务详情面板展示本地 agent tool 工作记录。

## 3. 验收条件

- [ ] rock 本地持久化 tool 工作记录（与上报缓冲分离，可回看）
- [ ] 记录可按 taskId/sessionId 关联
- [ ] rock 任务详情面板展示工作记录

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `workspace/rock/.../rock-tasks/src/index.ts` | 记录 `taskId ↔ sessionId` 映射；暴露工作记录查询 Remote |
| `workspace/rock/.../gateway-reporter/src/` | 新增持久化工作记录写入（不被 flush 清空） |
| `workspace/rock/.../rock-tasks/src/client/` | 任务详情面板 + 工作记录列表 |
| `workspace/rock/.../rock-tasks/src/client/locales.ts` | 新增文案 |

## 5. Fix 记录

（暂无）
