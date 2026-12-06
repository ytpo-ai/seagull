# Requirement: REQ-0164_CTO_AUTOMATION_REMOVAL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0164 |
| 所属 Feature | [INNER_MESSAGE](../feature/INNER_MESSAGE.md) |
| 所属 Plan | [AGENT_DESCRIPTION_REMOVAL_PLAN](../plan/AGENT_DESCRIPTION_REMOVAL_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-a0af4da9-c17a-4630-8870-999f559f37a8 |
| 状态 | done |
| 创建日期 | 2026-11-28 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

`inner-message-collaboration-automation.service.ts` 监听编排任务事件（`task.created` / `task.completed`），自动发送「CTO → 执行者 任务安排」「执行者 → CTO 回执/汇报」的拟人内部消息；这些消息经分发队列 + runtime bridge 会**真实触发接收方 Agent 再次执行**，与编排系统自身的任务派发/执行形成重复。其 CTO 定位通过 `name`/`description` 正则模糊匹配 `cto`，而种子角色中并无 `cto` 角色码（最接近为 `technical-architect`），定位脆弱。

### 2.2 目标

删除该自动化 service（含 `resolveCtoAgentId` 及 module 装配），消除 description 正则依赖、脆弱 CTO 定位与重复执行隐患。

### 2.3 验收条件

- [ ] `inner-message-collaboration-automation.service.ts` 文件删除
- [ ] `inner-message.module.ts` 中该 provider 及其 import 移除
- [ ] 代码库中不再有 `resolveCtoAgentId`、`ORCHESTRATION_CTO_AGENT_ID` 的 description/name 正则兜底
- [ ] 内消息直发/订阅/分发/bridge 其余链路不受影响（`InnerMessageService` / `InnerMessageDispatcherService` / `InnerMessageAgentRuntimeBridgeService` 保留）

## 3. 技术方案摘要

- 删除 `inner-message-collaboration-automation.service.ts` 全文件。
- `inner-message.module.ts` 移除 `InnerMessageCollaborationAutomationService` 的 provider 声明与 import。
- `ORCHESTRATION_TASK_EVENT_HOOK_CHANNEL` 的发布侧（`inner-message.service.ts:229` `publishTaskEvent`）保留，仅失去该订阅者；不影响 subscription 模式的 `publishMessage`。

### 影响范围

- **后端**：`inner-message-collaboration-automation.service.ts`、`inner-message.module.ts`
- **前端**：无
- **数据库**：无（历史 inner_message 数据保留）
- **API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0164_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 删除会移除「拟人 CTO 派发/汇报」行为（真实触发 Agent 执行），属产品决策，已与用户确认。
