# Requirement: AGENT_RUNTIME_REQ-007_CONNECTOR_HARNESS_DAEMON

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | AGENT_RUNTIME_REQ-007 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（connectors / daemon） |
| 所属 Plan | [SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN](../plan/SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | revoked（已回退） |
| 回退原因 | 方向调整：云端 ConnectorDaemon spawn 改为本地 ConnectorClient（Rock，基于 DSH）出站模型 + 认领模型（D-033），见 `EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` v6 |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

外部工具不会自己醒来，需要一个常驻 daemon 主动唤醒它（对齐 openrig daemon「owns sessions + 主动 wake」）。同时外部工具种类多（Pi/OpenCode/Codex/Kimi Work），需要两层 harness 契约（preset 快速接入 + contract 深度集成）来接入任意 agent。本需求落地形态 B 的契约层 + 常驻 daemon（`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` §3.2/§3.3，P1+P2）。

### 2.2 目标

1. `HarnessPreset`（声明式：`connectorType`/`transport`/`launch`/`wake`）快速接入。
2. `ConnectorHarness`（代码级：在 M2 `AgentConnector` SPI 上扩展 `wake`/`probe`/`terminate`）+ registry。
3. 常驻 `ConnectorDaemon`：`registerHarness` / `wake` / `probe`（working/idle/waiting）/ `sweepStalled` / owns session 所有权表。
4. `ConnectorTransport` 类型：`in-process | http-own | acp | a2a`（`acp`/`a2a` 预留字段）。

### 2.3 验收条件

- [ ] `HarnessPreset` 声明式接入：给定 `connectorType`+`launch` 命令即可注册。
- [ ] `ConnectorHarness` 契约：`createSession/getContext/completeSession` + `wake/probe/terminate` 接口完整。
- [ ] registry：按 `connectorType` 解析到对应 harness。
- [ ] `ConnectorDaemon`：`registerHarness` 建立 session 所有权表；`wake` 把任务投喂给 owner session；`probe` 返回 working/idle/waiting。
- [ ] `sweepStalled`：扫描租约过期 in-progress 条目（配合 REQ-006 sweep）。
- [ ] 单测：daemon 注册/wake/probe/sweep 断言。
- [ ] 相关测试通过；`AGENT_RUNTIME` 追溯表登记。

## 3. 技术方案摘要

- **契约**：`modules/connectors/harness/harness.types.ts`（`HarnessPreset` / `ConnectorHarness` / `ConnectorTransport` / `LaunchInput` / `ConnectorProcessHandle`，对齐 [`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD`](../technical/EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD) §3.3/§6）。
- **registry**：`modules/connectors/harness/connector-harness.registry.ts`（注册 + 解析）。
- **daemon**：`modules/connectors/daemon/connector-daemon.service.ts`（常驻，owns session 所有权表 + wake/probe/sweepStalled）。
- **复用**：M2 `connector-registry.service`（`AgentConnector` SPI）+ M3 `connector-session.service`。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/connectors/harness/` + `modules/connectors/daemon/`（新增）。
- **前端**：无。
- **数据库**：daemon session 所有权表 / harness 注册表（Mongo 或 Redis，实现定）。
- **API**：无新增对外端点（内部组件）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/AGENT_RUNTIME_REQ-007_DEVELOPMENT.md) | 已落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **约束**：D-008/D-009（形态 B 实习生拉起）/ CRITICAL #5（可观测）。
- **边界**：cli-headless spawn + 进程生命周期兜底属 REQ-008；本需求只落契约 + daemon 骨架（wake/probe/sweep）。
- **预留**：`transport = 'acp' | 'a2a'` 字段预留，本需求不实现；`terminal-type` wake 形态预留。
- **依赖**：A 轨 REQ-005 + REQ-006（work_items lease + sweep）；复用 M2（`AgentConnector` SPI/registry）。
