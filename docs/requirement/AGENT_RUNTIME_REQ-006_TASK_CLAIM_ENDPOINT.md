# Requirement: AGENT_RUNTIME_REQ-006_TASK_CLAIM_ENDPOINT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | AGENT_RUNTIME_REQ-006 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（connectors / 任务获取） |
| 所属 Plan | [SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN](../plan/SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | revoked（已回退） |
| 回退原因 | 方向调整：云端 spawn 模型改为本地 ConnectorClient（Rock，基于 DSH）+ 认领模型（D-033），见 `EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` v6 |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

`AGENT_CONNECTOR_PROTOCOL.MD` 定义的 5 个端点（sessions / context / chat/completions / events / complete）里**没有「领取任务」的端点**。外部长驻工具要「以角色执行」（D-009），需要自己从 Work Queue 拉任务并 claim。本需求落地形态 A 的领取端点 + claim 租约（`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` §2，P0）。

### 2.2 目标

1. `GET /connectors/sessions/:id/tasks` → `TaskAcquisition[]`（按 owner 角色/职级可领的队列条目）。
2. `POST /connectors/sessions/:id/tasks/:taskId/claim` → `ClaimResult`（幂等/冲突/租约）。
3. claim 三 outcome：`claim_granted`（授予 owner + lease）/ `claim_refused`（已被持有）/ `claim_waited`（并发冲突，退避重试）。
4. lease TTL + owner recovery sweep：租约过期未推进的 in-progress 条目回收 owner → 重新 pending 或告警（对齐 agent-queue，配合 A 轨 `sweepStalled`）。
5. 鉴权：复用 Agent API Key Bearer + session 归属校验（B4 同源，拒绝越权）。

### 2.3 验收条件

- [ ] `GET /tasks` 返回符合职级/场景的可领条目（`TaskAcquisition` 字段齐全）。
- [ ] `claim` 幂等：重复 claim 同一 task 返回一致结果，不产生双 owner。
- [ ] `claim_refused`：已被持有（租约未过期）时返回当前 owner，不重试。
- [ ] `claim_waited`：并发竞争时退避重试语义正确。
- [ ] lease TTL：租约过期未推进 → sweep 回收 owner → 重新 pending/告警。
- [ ] 鉴权：A 的 key claim B 的 session/task → 403；无效 key → 401。
- [ ] 敌意 QA：并发双领、越权 claim、伪造 complete 被拒。
- [ ] 相关测试通过；`AGENT_RUNTIME` 追溯表登记。

## 3. 技术方案摘要

- **类型**：`modules/connectors/contracts/task-acquisition.types.ts`（`TaskAcquisition` / `ClaimResult` / lease，对齐 [`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD`](../technical/EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD) §2.3/§6）。
- **service**：`modules/connectors/task-acquisition.service.ts`（`listTasks(sessionId)` + `claim(sessionId, taskId)`：原子条件更新授予 owner+lease，冲突返回 refused/waited）。
- **controller**：`modules/connectors/task-acquisition.controller.ts`（`GET /v1/connectors/sessions/:id/tasks` + `POST .../tasks/:taskId/claim`）。
- **sweep**：复用 A 轨 `work-queue.service.sweepStalled`（扫描租约过期 in-progress 条目回收）。
- **鉴权**：复用 `AgentApiKeyService`（M2）+ session 归属校验（M3）。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/connectors/`（task-acquisition service/controller + types）。
- **前端**：无（或 `AgentTaskRunner.tsx` 领取体验联动）。
- **数据库**：`work_items` 增加 `lease`（`leaseExpiresAt`/`leaseTtlSecs`）字段。
- **API**：`GET /v1/connectors/sessions/:id/tasks`、`POST /v1/connectors/sessions/:id/tasks/:taskId/claim`（对外）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/AGENT_RUNTIME_REQ-006_DEVELOPMENT.md) | 已落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **约束**：S2（owner 停滞重派）/ S4（双领竞态）/ B4（事件/来源校验复用 Agent Key）/ CRITICAL #5（可观测）。
- **边界**：harness/daemon（形态 B）属 REQ-007/008；本需求只落「领取端点 + claim 租约」。
- **依赖**：A 轨 REQ-005（`work_items` owner/lease + `work-queue.service`）；复用 M2（`AgentApiKeyService`）+ M3（`connector_sessions`）。
