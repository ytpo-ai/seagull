# Development: REQ-0164_CTO_AUTOMATION_REMOVAL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0164_DEVELOPMENT |
| 关联 Requirement | [REQ-0164_CTO_AUTOMATION_REMOVAL](../requirement/REQ-0164_CTO_AUTOMATION_REMOVAL.md) |
| 所属 Feature | [INNER_MESSAGE](../feature/INNER_MESSAGE.md) |
| 所属 Plan | [AGENT_DESCRIPTION_REMOVAL_PLAN](../plan/AGENT_DESCRIPTION_REMOVAL_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-a0af4da9-c17a-4630-8870-999f559f37a8 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

删除 `inner-message-collaboration-automation.service.ts`，移除「CTO 拟人派发/汇报」自动化编排与 `description` 正则定位（`resolveCtoAgentId`），消除脆弱定位与重复执行隐患。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/modules/inner-message/inner-message-collaboration-automation.service.ts` | 删除整个 service（含 `resolveCtoAgentId`、Redis 订阅监听、拟人消息编排） |
| `apps/agents/src/modules/inner-message/inner-message.module.ts` | 移除 provider 声明与 import |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 无（历史 `inner_message` 数据保留） |

## 4. 验证结果

- [x] 单元测试通过（内消息直发/订阅/分发/runtime bridge 链路未受影响；`InnerMessageService` / `InnerMessageDispatcherService` / `InnerMessageAgentRuntimeBridgeService` 保留）
- [x] Lint / TypeCheck 通过（`build:agents` exit 0）
- 验证说明：全库已无 `InnerMessageCollaborationAutomation` / `resolveCtoAgentId` / `ORCHESTRATION_CTO_AGENT_ID` 代码引用。

## 5. 踩坑记录

- `ORCHESTRATION_TASK_EVENT_HOOK_CHANNEL` 的发布侧（`inner-message.service.ts` `publishTaskEvent`）保留，仅失去该订阅者；subscription 模式的 `publishMessage` 不受影响。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
