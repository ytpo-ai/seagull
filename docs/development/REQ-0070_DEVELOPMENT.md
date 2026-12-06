# 开发记录：REQ-0070（字段 + 需求拆解 + 子任务进度 + 消息联动）

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0070_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

补齐任务数据面与协作闭环：任务增 priority/dueAt/tags 字段（创建/编辑/列表）；需求支持「拆解」为子任务（parentId 透传）并在详情展示子任务进度；消息联动按复审定稿落地——`assignee`（人）初步分配不发消息，仅指定 `executorId`（agent Bot）后向该 agent 发 inner-message。

## 2. 代码改动点

### Seagull 后端

| 文件 | 改动 |
|---|---|
| `schemas/work-item.schema.ts` | `WorkItem` 增 `priority`（low/medium/high）/`dueAt`/`tags` |
| `modules/work-queue/contracts/work-item.types.ts` | Create/Update 输入增 priority/dueAt/tags |
| `modules/work-queue/work-queue.service.ts` | create/update 落 priority/dueAt/tags；新增 `notifyExecutor`（task 且 executorId 非空时向该 agent 发 direct inner-message，source=work-queue），接入 create/assign/run |
| `modules/work-queue/work-queue.module.ts` | 注册 InnerMessage schema |

### Seagull 前端

| 文件 | 改动 |
|---|---|
| `services/workQueueService.ts` | WorkItem/create/update 增 priority/dueAt/tags |
| `pages/WorkQueue.tsx` | 创建/编辑表单字段；需求行内「拆解」按钮（CreateTaskModal parentId 透传、隐藏类型选择）；需求详情子任务列表；列表展示优先级/截止/标签 |

## 3. 验证

- 后端新增「assign 指定 bot 后发 inner-message」「需求不触发」用例，28 测试通过。
- 前端 `tsc --noEmit` 通过。

## 4. 踩坑记录

- 消息联动最初不清楚「发给谁」：inner-message 是 agent↔agent（receiverAgentId 必填），而 assignee 是人类员工。经产品澄清（assignee 初步分配不发、executorId 指定才发 agent）后，`notifyExecutor` 仅对 `executorId`（agent Bot）发消息，避免造出无人接收的通知。

## 5. 关联 Fix

（暂无）
