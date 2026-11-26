# Plan: 任务管理功能补齐（需求拆解 + 字段 + 通知 + 可观测性）

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0225 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) / [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 优先级 | — |
| 创建日期 | 2026-11-17 |

> 上游：[TASK_MANAGEMENT_AUDIT.md](./TASK_MANAGEMENT_AUDIT.md)（§4 / §5 功能完善度）
> 类型：plan
> 状态：✅ 已确认（2026-11-17）
> 日期：2026-11-17

## 1. 背景

审计 §4 / §5 功能完善度遗留：①需求→任务拆解闭环（父子模型）只做一半；②任务核心字段偏薄（无优先级/截止/标签）；③分配/验收/驳回/阻塞无消息中心联动；④Rock 执行过程无可观测性（无实时心跳视图）。

## 2. 目标

1. 需求详情可拆子任务、看子任务进度（父子模型落地）。
2. 任务增优先级 / 截止时间 / 标签字段。
3. 分配 / 验收 / 驳回 / 阻塞联动消息中心通知。
4. Rock 执行过程实时可观测（进度 / 轮数 / 当前步骤）。

## 3. 执行步骤

1. [ ] 后端 schema 增 priority/dueAt/tags + 需求拆解端点
2. [ ] 前端需求拆解 UI + 字段编辑
3. [ ] 消息中心联动（分配/验收/驳回/阻塞触发通知）
4. [ ] Rock 执行可观测性（实时心跳 / 进度视图）

## 4. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0070 | 需求拆解 UI + 优先级/截止/标签 + 通知联动 | [链接](../requirement/REQ-0070_BREAKDOWN_FIELDS_NOTIFY.md) | draft |
| REQ-0071 | Rock 执行过程可观测性 | [链接](../requirement/REQ-0071_ROCK_OBSERVABILITY.md) | draft |

## 5. 关键影响点

- **后端 schema / API**：work_item 字段 + 拆解端点 + 消息触发
- **前端**：WorkQueue.tsx 需求详情
- **Rock**：rock-tasks 执行视图
- **文档**：ENUMS §12 + feature 追溯表

## 6. 风险与依赖

- 需求拆解依赖 REQ-0066 状态机（planning/planned）落地。
- 消息联动依赖 message-center 模块（已就绪，仅需接入）。
- 可观测性依赖 connector 事件流（已具备 llm/step/run 事件，需 Rock 端订阅渲染）。

## 7. 验收标准

- [ ] 需求页可拆子任务并查看进度
- [ ] 任务含优先级/截止/标签并可编辑
- [ ] 分配/验收/驳回/阻塞触发消息通知
- [ ] Rock 执行中可见实时进度/轮数
