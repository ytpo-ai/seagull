# Plan: SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION（M4b · 外部 agent 领取/拉起）

> 本文件是 [`SEAGULL_CONTROL_PLANE_PLAN`](./SEAGULL_CONTROL_PLANE_PLAN.md) 顶层 roadmap 的 **M4 里程碑 sub-plan（B 轨）**。
> M4 顶层因「领取/拉起」层体量大、单 plan 会超 3 个 requirement，已拆为**两个 sub-plan**（见 roadmap §4 M4 / §5 拆解表 / §7 风险）：
> - **A 轨**：[`SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN`](./SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN.md)——工作队列 + 评价/Skill 闭环。
> - **B 轨（本文件）**：外部 agent 领取/拉起（claim 端点 / harness / daemon / spawn）。
>
> 依赖关系：本 plan 的 claim 端点依赖 A 轨 Work Queue 模块落地（`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` §8 P0 前置）。故 **A 轨先于 B 轨**执行。
>
> 上游决策依据：`docs/product/DECISIONS.md` D-008（实习生 = 临时拉起外部工具）/ D-009（外部工具以角色执行）/ D-019（Agent 长期 API Key，session token 留后续）/ D-030（工作队列）；技术设计沿用 [`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD`](../technical/EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD)（§2 形态 A / §3 形态 B / §4 形态 C / §8 落地步骤 P0–P7）。收口约束：`CEO_REVIEW.md` S2（owner 停滞）/ S3（事件来源校验复用 Agent Key）/ CRITICAL #5（可观测）。

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（connectors / daemon）· [AGENT_MG](../feature/AGENT_MG.md)（实习生/角色） |
| 上游 roadmap | [SEAGULL_CONTROL_PLANE_PLAN](./SEAGULL_CONTROL_PLANE_PLAN.md) §4 M4（B 轨） |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | revoked（已回退） |
| 优先级 | high |
| 创建日期 | 2026-11-14 |

## 2. 背景

A 轨落地了 Work Queue（义务本体），但外部 agent「如何获取任务、并启动执行」这一环仍是空的：现状代码是 seagull 用 HTTP 把任务**推**给常驻 opencode server（旧形态 C），而产品决策 D-008/D-009 要求外部工具**主动拉角色、拉任务、自己跑**（新形态 A/B）。本 plan 补出「从推到拉」的完整链路，对齐 openrig 的 daemon + harness contract + claim/queue 形态。

三种形态（`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` §1）：

| 形态 | 谁发起 | 任务来源 | 启动方式 | 状态 |
|---|---|---|---|---|
| A. 长驻外部工具「以角色执行」 | 外部工具主动 | 自己领 Work Queue | `createSession` → `getContext` → 自己 loop | 本 plan REQ-006 |
| B. 实习生临时拉起 | seagull daemon 主动 spawn | Work Queue 里 intern 级一次性任务 | daemon spawn 进程 → 5 步协议 | 本 plan REQ-007/008 |
| C. 旧 opencode 专线 | seagull 内建 runtime | agent-task 队列 | HTTP 推给常驻 opencode server | 本 plan REQ-008 收敛 |

核心原则：**对齐 openrig 的 daemon / harness / queue 形态**（已被证明可行），Seagull 的差异化仍放在「身份/记忆注入 + 成本感知 Proxy + 评价反馈」，不在任务获取机制上另造轮子。

## 3. 目标

1. **形态 A · 领取端点 + claim 租约**（P0）：`GET /connectors/sessions/:id/tasks` + `POST /connectors/sessions/:id/tasks/:taskId/claim`，claim 幂等/冲突/租约（`claim_granted/refused/waited` + lease TTL）+ owner recovery sweep（对齐 tirith / agent-queue）。
2. **形态 B · harness 契约 + 常驻 daemon**（P1+P2）：`ConnectorHarness` / `HarnessPreset` 两层契约（在 M2 `AgentConnector` SPI 上扩展）+ registry + 常驻 `ConnectorDaemon`（`registerHarness`/`wake`/`probe`/`sweepStalled`）。
3. **形态 B · spawn + 分布式 + 形态 C 收敛**（P3+P4+P7）：cli-headless spawn + 进程生命周期兜底（exit/超时/崩溃/取消）+ 分布式调度（Redis 队列 + Worker + 会话所有权恢复）+ 旧 opencode 专线收敛为 `HarnessPreset(transport='http-own')`。

> **预留（本里程碑不排期）**：ACP / A2A transport（P5）；session token 级隔离（P6，D-019 后续）；`terminal-type` wake 形态（交互式）。

## 4. 执行步骤

1. **REQ-006 · 领取端点 + claim 租约**：新增 `modules/connectors/task-acquisition.*`（`GET /tasks` + `POST /tasks/:taskId/claim`）+ claim 幂等/冲突/租约（lease TTL）+ owner recovery sweep（复用 A 轨 `work-queue.service` 的停滞重派）+ 单测。

2. **REQ-007 · harness 契约 + daemon 常驻**：新增 `modules/connectors/harness/*`（`HarnessPreset`/`ConnectorHarness` 两层 + registry）+ `modules/connectors/daemon/connector-daemon.service.ts`（`registerHarness`/`wake`/`probe`/`sweepStalled`，常驻 + session 所有权表）+ 单测。

3. **REQ-008 · spawn + 生命周期 + 分布式 + 形态 C**：新增 cli-headless spawn（注入 `SEAGULL_BASE_URL`/`SEAGULL_SESSION_ID`/`SEAGULL_AGENT_API_KEY` 环境变量三件套）+ 进程生命周期兜底（exit 映射/卡死探测 SIGTERM→SIGKILL/崩溃 `finalize`/取消 `terminate`）+ 分布式调度（复用 Redis 队列 + Worker + 会话所有权恢复）+ 旧 opencode 收敛为 `HarnessPreset(http-own)` + 单测。

4. **可观测 + 测试 + 文档**：claim 冲突/租约回收/进程崩溃兜底埋点 + runbook；敌意 QA（越权 claim、并发 claim、伪造 complete）；更新 `AGENT_RUNTIME` / `AGENT_MG` 追溯表 + 回链 roadmap §5。

## 5. Requirement 拆解

> 依 `docs/rules/REQUIREMENT.md`：B 轨的「领取端点 + claim」「harness 契约 + daemon」「spawn + 分布式 + 形态 C」是三个**可独立验收**的子交付物（claim 可独立 pull/租约验收；daemon 可独立注册/唤醒验收；spawn 可独立拉起真实 CLI + 崩溃兜底验收），故 **1 plan → 3 requirement**（与 roadmap §5「预计 requirement: 3」一致）。

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| AGENT_RUNTIME_REQ-006 | 领取端点 + claim 幂等/冲突/租约 + owner sweep（形态 A） | [AGENT_RUNTIME_REQ-006_TASK_CLAIM_ENDPOINT](../requirement/AGENT_RUNTIME_REQ-006_TASK_CLAIM_ENDPOINT.md) | revoked |
| AGENT_RUNTIME_REQ-007 | ConnectorHarness/HarnessPreset 契约 + registry + ConnectorDaemon（形态 B 契约层） | [AGENT_RUNTIME_REQ-007_CONNECTOR_HARNESS_DAEMON](../requirement/AGENT_RUNTIME_REQ-007_CONNECTOR_HARNESS_DAEMON.md) | revoked |
| AGENT_RUNTIME_REQ-008 | cli-headless spawn + 进程生命周期兜底 + 分布式调度 + 形态 C 收敛 | [AGENT_RUNTIME_REQ-008_CLI_LAUNCH_LIFECYCLE](../requirement/AGENT_RUNTIME_REQ-008_CLI_LAUNCH_LIFECYCLE.md) | revoked |

## 6. 关键影响点

- **后端**（`app/backend/apps/agents/src/`）：扩展 `modules/connectors/`（`task-acquisition` 领取端点、`harness/` 契约 + registry、`daemon/` 常驻进程）；复用 `modules/work-queue/`（A 轨）与 `agent-tasks/`（Redis 队列 + Worker 模式）。
- **数据库**：复用 `work_items`（owner/lease/status）；新增 daemon session 所有权表 / harness 注册表（可 Mongo 或 Redis，视实现）。
- **API**：`GET /v1/connectors/sessions/:id/tasks`、`POST /v1/connectors/sessions/:id/tasks/:taskId/claim`（对外，Bearer agent key 鉴权）。
- **部署**：新增常驻 `ConnectorDaemon` 进程 + 分布式 Worker（复用 Redis 队列）；cli-headless 子进程 spawn。
- **前端**（`app/frontend/src/pages/`）：扩展 `AgentTaskRunner.tsx`（领取/拉起体验）+ 队列页联动。
- **测试**：claim 幂等/冲突/租约、并发 claim、进程崩溃兜底、敌意 QA（越权 claim、伪造 complete、卡死探测）。
- **文档**：`AGENT_RUNTIME` / `AGENT_MG` 追溯表 + roadmap §5。

## 7. 风险与依赖

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| claim 并发冲突（双领） | 同一任务被两个 agent 领走 | claim 原子操作（条件更新）+ 唯一 owner 约束 + `claim_refused/waited` 语义（对齐 tirith） |
| 子进程卡死/崩溃 | connector session 永远停在 in-progress | daemon 兜底 `finalize` + exit 映射 + 卡死探测（SIGTERM→SIGKILL），对齐 `agent-task.worker` |
| session token 缺失（D-019 坑） | 形态 B 一次性任务无法额度/身份隔离 | 第一版接受「实习生共享 agent key」（roadmap §7 已记录），P6 补 session token |
| 分布式 daemon 调度复杂度 | spawn 节点选择、stdout 回传、daemon 重启恢复 | 复用 Redis 队列 + Worker + 会话所有权表恢复（对齐 openrig systemd restore） |
| cli-headless 输出回传重复计费 | stdout JSONL 与 `/events` 双通道重复 | 明确单一回传通道（stdout 解析 或 /events 上报），避免重复计费（`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` §9 问题 5） |
| 依赖 | — | 依赖 A 轨（`work-queue.service` 停滞重派 + `work_items` owner/lease）；复用 M2（`AgentConnector` SPI/registry + `agent_api_keys` 鉴权）；复用 M3（`connector_sessions`） |

## 8. 备注

- 本 sub-plan 不承载实现级细节（claim 乐观锁实现、daemon 会话所有权表存储、spawn 命令模板），下沉到 requirement + development。
- **边界**：A 轨的 Work Queue 本体（数据模型 + 状态机 + 指派语义）不在本 plan；本 plan 只落「外部 agent 如何获取任务并启动执行」。
- **预留**：ACP/A2A（P5）、session token（P6）、`terminal-type` wake 均不排期，`ConnectorHarness` 契约预留 `transport = 'acp' | 'a2a'` 字段。
- 与 roadmap §4 依赖关系一致：B 轨依赖 M2（`AgentConnector` SPI/registry）+ M3（`connector_sessions`）+ A 轨（Work Queue）。
