# Requirement: AGENT_RUNTIME_REQ-008_CLI_LAUNCH_LIFECYCLE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | AGENT_RUNTIME_REQ-008 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（connectors / 进程生命周期） |
| 所属 Plan | [SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN](../plan/SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | revoked（已回退） |
| 回退原因 | 方向调整：云端 spawn 子进程改为本地 ConnectorClient（Rock，基于 DSH）本地 spawn + 出站上报，见 `EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` v6 |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

形态 B（实习生临时拉起）需要 daemon 真正 spawn 一个外部 CLI（headless）跑一次性任务，并兜底进程崩溃/卡死/取消，否则 connector session 永远停在 in-progress。同时自托管多实例下 spawn 发生在哪台机器、daemon 重启后子进程怎么办，需要分布式调度 + 会话所有权恢复。本需求落地 cli-headless spawn + 进程生命周期 + 分布式调度 + 形态 C 收敛（`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` §3.6/§3.7/§4，P3+P4+P7）。

### 2.2 目标

1. cli-headless spawn：按 `HarnessPreset.launch.command` spawn CLI，注入环境变量三件套（`SEAGULL_BASE_URL` / `SEAGULL_SESSION_ID` / `SEAGULL_AGENT_API_KEY`）。
2. 进程生命周期兜底：exit 码映射终态（0=succeeded，非 0=failed）；卡死探测（`inactivityTimeoutMs` 无输出 → SIGTERM → 超时 SIGKILL）；崩溃兜底 `finalize(handle, 'failed')` → `POST /complete { outcome }`；取消/超时 `terminate(handle, reason)` → 回写队列状态。
3. 分布式调度：Work Queue wake → ConnectorScheduler(选节点) → 目标节点 Daemon Worker → spawn；daemon 重启后从 session 所有权表恢复子进程。
4. 形态 C 收敛：旧 opencode 专线收敛为 `HarnessPreset(transport='http-own')`（保留「opencode 以 http-server 常驻」形态，废弃「推任务」语义）。

### 2.3 验收条件

- [ ] spawn：按 launch 命令拉起 CLI，注入三件套环境变量；子进程退出码映射终态正确。
- [ ] 卡死探测：无输出超时 → SIGTERM → 超时 SIGKILL。
- [ ] 崩溃兜底：子进程异常退出 → `finalize('failed')` → `POST /complete { outcome: 'failed' }`。
- [ ] 取消/超时：`terminate` 回写队列状态（reject/重派）。
- [ ] 分布式调度：scheduler 选节点 + daemon 重启后从所有权表恢复。
- [ ] 形态 C：`opencode` 以 `HarnessPreset(transport='http-own')` 注册，旧「推任务」路径不新增调用。
- [ ] 单测：exit 映射、卡死探测、崩溃兜底断言。
- [ ] 相关测试通过；`AGENT_RUNTIME` / `AGENT_MG` 追溯表登记。

## 3. 技术方案摘要

- **spawn**：`modules/connectors/daemon/connector-process.service.ts`（`launch` → spawn CLI + 注入环境变量，返回 `ConnectorProcessHandle`）。
- **生命周期**：`exit` 监听 + `withActivityAwareTimeout`/`withAbsoluteDeadline`（对齐 `agent-task.worker.ts`）+ `finalize`/`terminate`。
- **分布式**：`ConnectorScheduler`（选节点）+ 复用 Redis 队列 + Worker 模式；会话所有权表恢复。
- **形态 C**：`OpencodeAgentExecutorEngine`/`OpenCodeAdapter` 的「推任务」语义收敛为 `HarnessPreset(transport='http-own')` 注册。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/connectors/daemon/`（process service + scheduler）+ `modules/opencode/`（收敛）。
- **前端**：`app/frontend/src/pages/AgentTaskRunner.tsx`（领取/拉起体验）。
- **数据库**：复用 `work_items`（lease/status）+ session 所有权表。
- **部署**：常驻 daemon 进程 + 分布式 Worker（复用 Redis）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/AGENT_RUNTIME_REQ-008_DEVELOPMENT.md) | 已落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **约束**：D-008（实习生临时拉起）/ S2（停滞重派）/ CRITICAL #5（可观测）。
- **边界**：ACP/A2A（P5）、session token（P6）不排期；本需求只落 spawn + 生命周期 + 分布式 + 形态 C。
- **依赖**：REQ-007（harness + daemon）+ REQ-006（claim/lease）+ M3（`connector_sessions`）。
