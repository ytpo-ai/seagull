# 外部 Agent 拉起与任务获取（EXTERNAL AGENT LAUNCH & TASK ACQUISITION）技术设计

> 版本：v2（对齐 openrig daemon + harness contract）
> 日期：2026-11-14
> 范围：外部 agent 工具（Pi / OpenCode / Codex / Kimi Work）的「任务获取」与「启动执行」链路
> 关联决策：`docs/product/DECISIONS.md` D-008 / D-009 / D-018 / D-019 / D-028 / D-030
> 关联文档：`docs/technical/AGENT_CONNECTOR_PROTOCOL.MD`（接入协议）· `docs/technical/WORK_QUEUE.MD`（工作队列）· `docs/product/TEAM_AND_ROLE.md`（角色/职级）
> 路线归属：已并入 `docs/plan/SEAGULL_CONTROL_PLANE_PLAN.md` M4（工作队列 + 领取/拉起 + 评价/Skill）；本文 §8 落地步骤 P0–P7 对应 M4「领取/拉起」sub-plan
> 外部参照：[openrig](https://github.com/mvschwarz/openrig)（daemon / seat / queue / harness contract / proof judges）· [task-graph-mcp](https://raw.githubusercontent.com/oortonaut/task-graph-mcp/75f71d6286b10686fd4c88a38cdef7e9ee1ab1d0/docs/WORKFLOW_TOPOLOGIES.md)（pull/push/mixed）· [tirith](https://raw.githubusercontent.com/eabz/tirith/refs/heads/main/docs/1-about/04-primitives.md)（claim 租约）

---

## 0. 定位

本文填补 `AGENT_CONNECTOR_PROTOCOL.MD` 与 `WORK_QUEUE.MD` 之间的**结构性缺口**：前者定义了「外部工具连接进来之后」的 5 步协议，后者定义了「义务如何传递」，但两者之间的「**外部 agent 如何获取到任务、并启动执行**」这一环没有任何设计。

现状代码里这一环是「seagull 用 HTTP 把任务**推**给常驻 opencode server」（旧形态）；而产品决策（D-008 / D-009）要求的是「外部工具主动**拉**角色、拉任务、自己跑」（新形态）。本文从「推」到「拉」之间，补出完整的拉起与任务获取链路。

**v2 核心修订**：`ConnectorLauncher` 升级为常驻 `ConnectorDaemon`（对齐 openrig 的 daemon，主动唤醒 + owns session + 生命周期兜底）；`LaunchSpec` 升级为 `HarnessPreset` + `ConnectorHarness` 两层（对齐 openrig 的「preset 快速接入 + harness contract 深度集成」）；补齐 claim 幂等/冲突/租约（对齐 tirith / agent-queue）。

---

## 1. 三种形态总纲

外部 agent「获取任务 + 启动执行」实际上有三种形态，不能混为一谈：

| 形态 | 谁发起 | 任务从哪来 | 启动方式 | 对应决策 | 状态 |
|---|---|---|---|---|---|
| **A. 长驻外部工具「以角色执行」** | 外部工具主动 | 连上 seagull 后**自己领 Work Queue** | `createSession` → `getContext` → 自己 loop | D-009 / D-018 | 待设计（§2） |
| **B. 临时拉起（实习生）** | seagull daemon 主动 spawn | Work Queue 里 `intern` 级一次性任务 | daemon spawn 进程 → 进程内走 5 步协议 | D-008 | 待设计（§3） |
| **C. 旧 opencode 专线** | seagull 内建 runtime | agent-task 队列 / 前端 / 站内消息 | HTTP 推给常驻 opencode server | 旧实现 | 退役路径（§4） |

- **A 和 B 是「外部 agent」的正解**；C 是现状里唯一实现、但产品方向已转向 A/B 的旧形态。
- A 与 B 的差异本质是**生命周期**：A 长驻（有 session 复用、可领长期任务）；B 短生命周期（一次性任务、无长期记忆，D-008）。
- **两种形态的「唤醒」都由 `ConnectorDaemon` 承担**（§3.2）——这是对齐 openrig 后最重要的架构修正：外部工具不会自己醒来，必须有一个 daemon 主动唤醒它。

---

## 2. 形态 A：长驻外部工具「以角色执行」

### 2.1 任务来源：Work Queue「领取（pull）为主」

任务来源已定案（`WORK_QUEUE.MD` §7）：**领取(pull)为主，强制指派兜底，停滞超时自动重派**。

```
需求(requirement) ──经理层规划──► 任务(task) ──执行层领取──► 验收(accepted, D-028)
```

长驻外部工具要「以某个 seagull 角色执行」（D-009），意味着它领取的队列条目 `owner` 必须是**该角色对应的 agent seat**。职级映射见 `TEAM_AND_ROLE.md` §2（经理层领需求，执行层领任务，实习生领一次性任务）。

### 2.2 领取任务端点

`AGENT_CONNECTOR_PROTOCOL.MD` 定义的 5 个端点只有 `sessions / context / chat/completions / events / complete`，**没有一个「领取任务」的端点**。需新增：

```
GET  /connectors/sessions/:id/tasks              → TaskAcquisition[]
POST /connectors/sessions/:id/tasks/:taskId/claim → ClaimResult
```

### 2.3 claim 幂等 / 冲突 / 租约（对齐 tirith / agent-queue）

「领取」不是简单一行 `update(owner=...)`。参考 tirith 的 `claim_granted / claim_refused / claim_waited` + lease TTL，以及 agent-queue 的 owner recovery sweep，claim 必须是**带租约的原子操作**：

```ts
interface ClaimResult {
  outcome: 'claim_granted' | 'claim_refused' | 'claim_waited';
  /** 领取成功后授予租约，超时未推进则释放（防 owner 停滞占用） */
  lease?: { expiresAt: string; ttlSecs: number };
  reason?: string;
}
```

三个 outcome 的语义：

| outcome | 触发 | 处理 |
|---|---|---|
| `claim_granted` | 条目无人领 / 租约已过期 | 授予 owner + 租约 |
| `claim_refused` | 条目已被他人持有（租约未过期） | 返回当前 owner，请求方不重试 |
| `claim_waited` | 并发竞争 + 冲突 | 短暂等待后重试（退避） |

**owner recovery sweep（对齐 agent-queue）**：daemon 周期性扫描租约过期的 in-progress 条目，回收 owner → 重新进入 pending 或告警（对应 `WORK_QUEUE.MD` §7「停滞超时自动重派」）。

### 2.4 边界：记忆「待办」≠ 工作队列「义务」

`RoleContext.memory` 里已有「当前承诺 / 待办」（`MEMORY.md` §7），但不能用它替代任务获取：

| | 记忆待办（memory.todo） | 工作队列条目（WorkItem） |
|---|---|---|
| 性质 | 记忆（告知性） | 义务（durable obligation，必须有人做） |
| 完成判定 | 无 | 验收人接受（D-028） |
| 可追溯 | 弱 | history + handoff + wake |

这是 D-030「消息与工作分离」的红线：**任务获取必须走 Work Queue，不能走记忆注入**。

---

## 3. 形态 B：实习生临时拉起（ConnectorDaemon）

这是 D-008「实习生 = 临时拉起外部 agent 工具跑一次性任务」的技术落地。对齐 openrig 后，形态 B 由**常驻 `ConnectorDaemon`** 承担，而非一次性 launcher。

### 3.1 时序（daemon 主动唤醒 + spawn）

```mermaid
sequenceDiagram
    participant WQ as Work Queue
    participant DM as ConnectorDaemon(常驻,新增)
    participant CON as Connectors 模块
    participant PROC as 外部工具进程(pi/codex CLI)
    participant PROXY as LLM Proxy
    participant MEM as 记忆编排层

    Note over WQ: ① 一次性任务入队(owner=intern / 无人领)
    WQ->>DM: ② wake：wakeAt 到期 / wakeEvent 触发 / TTL 停滞
    DM->>CON: ③ POST /connectors/sessions<br/>{connectorType, agentId, scenario, startConfig}
    CON-->>DM: ④ sessionId + RoleContext(身份+记忆+注入层) + agent-api-key

    DM->>PROC: ⑤ 按 harness launch 命令 spawn CLI(headless)<br/>注入连接信息 + 任务 prompt
    Note over PROC: 启动环境：<br/>SEAGULL_BASE_URL / SESSION_ID / AGENT_API_KEY
    PROC->>CON: ⑥ GET /connectors/sessions/:id/context<br/>（拉最新 RoleContext，兜底 D-003）

    loop 执行期
        PROC->>PROXY: ⑦ POST /v1/chat/completions (Bearer agent-key)
        PROXY->>MEM: 记忆注入 → 模型路由 → 转发上游
        PROXY-->>PROC: 流式/非流式结果
        PROC->>CON: ⑧ POST /connectors/sessions/:id/events<br/>(tool.call / llm.usage / step.complete)
        CON->>MEM: 落 action-logs/usage → 抽取/评价
    end

    PROC-->>DM: ⑨ 进程退出(exit code)
    DM->>CON: ⑩ POST /connectors/sessions/:id/complete
    CON->>MEM: 记忆整理 + 行为评价(agent_run_scores)
    DM->>WQ: ⑪ 回写任务状态(awaiting-review / accepted)
```

### 3.2 ConnectorDaemon 组件（对齐 openrig daemon）

openrig 的 daemon 是**常驻后台进程**，它 owns 所有 agent 会话，并「把提醒打字进 agent 终端，因为 agent 不能自己醒来」（[openrig Wakes](https://openrig.dev/features/wake-timers)）。Seagull 的 `ConnectorDaemon` 继承同一职责模型：

```ts
// apps/agents/src/modules/connectors/daemon/connector-daemon.service.ts

export interface ConnectorDaemon {
  /** 启动时加载所有 harness，建立 session 所有权表（对齐 openrig daemon owns sessions） */
  registerHarness(harness: ConnectorHarness): void;

  /** 主动唤醒：wakeAt/wakeEvent 到期时，把任务「投喂」给 owner session（不是等 agent pull） */
  wake(sessionId: string, task: TaskAcquisition): Promise<void>;

  /** 拉起（形态 B）：spawn 一次性工具进程，返回进程句柄 */
  launch(input: LaunchInput): Promise<ConnectorProcessHandle>;

  /** 主动终止（超时/取消） */
  terminate(handle: ConnectorProcessHandle, reason: string): Promise<void>;

  /** 兜底结束：进程崩溃/卡死时补 complete */
  finalize(handle: ConnectorProcessHandle, outcome: 'success' | 'failed'): Promise<void>;

  /** 存活性探测（对齐 openrig 的 live activity：working/idle/waiting） */
  probe(sessionId: string): Promise<'working' | 'idle' | 'waiting'>;

  /** owner 停滞扫描：回收租约过期的 in-progress 条目（对齐 agent-queue sweep） */
  sweepStalled(): Promise<void>;
}

interface LaunchInput {
  harness: string;              // harness 标识（'codex' | 'pi' | 'opencode' | ...）
  agentId: string;              // 绑定的 seagull agent（角色）
  scenario: string;             // 'task' | 'one-shot' | ...
  task: { id: string; title: string; description: string };
  startConfig?: { enabledLayers?: string[]; disabledLayers?: string[] };
}

interface ConnectorProcessHandle {
  launchId: string;
  sessionId: string;
  pid?: number;
  child?: unknown;              // Node child_process 句柄
  status: 'starting' | 'running' | 'exited' | 'failed';
  exitCode?: number | null;
  startedAt: string;
}
```

**daemon 与 launcher 的本质区别**（v2 关键修订）：

| | v1 ConnectorLauncher | v2 ConnectorDaemon |
|---|---|---|
| 生命周期 | 一次性（拉起即弃） | 常驻（owns session 所有权表） |
| 唤醒 | 被动（等 wake 事件） | 主动（wake + probe + sweep） |
| 职责 | launch/terminate/finalize | + registerHarness / wake / probe / sweepStalled |
| 参照 | 无 | openrig daemon |

### 3.3 ConnectorHarness / HarnessPreset（对齐 harness contract）

openrig 用「**short preset gets a harness running, published contract covers deeper integration**」（[harness contract](https://openrig.dev/features/harness-contract)）分层接入任意 agent。Seagull 对齐为两层：

```ts
/** 简配置（快速接入）：对应 openrig 的 preset，声明式、零代码 */
interface HarnessPreset {
  connectorType: string;         // 'pi' | 'opencode' | 'codex' | 'kimi' | ...
  transport: ConnectorTransport; // 见下表

  /** 启动命令（cli-headless 形态） */
  launch?: {
    command: string[];           // ['codex', 'exec', '{prompt}']
    env: string[];               // ['SEAGULL_BASE_URL', 'SESSION_ID', 'AGENT_API_KEY']
  };

  /** 唤醒方式（对齐 openrig 三种 wake 形态） */
  wake?: {
    mode: 'spawn-inject' | 'http-push' | 'terminal-type';
    endpoint?: string;           // http-push 形态的目标入口
  };
}

/** 完整契约（深度集成）：对应 openrig 的 harness contract，代码级 */
interface ConnectorHarness {
  readonly connectorType: string;
  readonly transport: ConnectorTransport;

  // —— 复用 AGENT_CONNECTOR_PROTOCOL.MD §3.1 的生命周期 ——
  createSession(input: CreateSessionInput): Promise<SessionInfo>;
  getContext(sessionId: string): Promise<RoleContext>;
  startExecution?(input: ExecutionInput): Promise<ExecutionResult>;
  subscribeEvents?(sessionId: string, onEvent: (e: ConnectorEvent) => void): Promise<void>;
  completeSession(sessionId: string): Promise<void>;

  // —— daemon 协作（v2 新增，对齐 openrig daemon） ——
  wake?(sessionId: string, task: TaskAcquisition): Promise<void>;
  probe?(sessionId: string): Promise<'working' | 'idle' | 'waiting'>;
  terminate?(sessionId: string, reason: string): Promise<void>;
}
```

### 3.4 Transport 与 wake 形态（对齐 ACP / A2A）

openrig 已经用 **ACP（Agent Client Protocol）和 A2A（Agent-to-Agent）** 标准协议 delegate 给外部 agent（[ACP and A2A agents](https://openrig.dev/features/other-agents)）。Seagull 的 transport 不再完全自造：

```ts
type ConnectorTransport =
  | 'in-process'    // 内建 runtime（D-002）
  | 'http-own'      // 自造 HTTP（第一版已定义：/v1/chat/completions + /events）
  | 'acp'           // 对齐 ACP（Zed 生态）
  | 'a2a';          // 对齐 A2A（Google 生态）
```

三种 wake 形态（对齐 openrig daemon「打字唤醒」的推广）：

| wake.mode | 说明 | 适用 transport |
|---|---|---|
| `spawn-inject` | daemon spawn 时把任务注入启动参数/env（形态 B） | cli-headless |
| `http-push` | daemon 主动 POST 任务到外部工具暴露的 webhook/入口 | http-own / a2a |
| `terminal-type` | daemon 向交互式 agent 终端注入文本（openrig 原形态） | 交互式（预留，第一版可不做） |

### 3.5 连接信息注入

最小闭环是**环境变量三件套**：

```
SEAGULL_BASE_URL      = <connectors 端点基址>
SEAGULL_SESSION_ID    = <③ 返回的 sessionId>
SEAGULL_AGENT_API_KEY = <agent 级长期 key, D-019>
```

**安全与生命周期隐患**：实习生是短生命周期，但 D-019 明确「第一版只有 agent 级长期 key，不做 session token」。这意味着每次 spawn 复用同一 agent key，**无法做到「本次任务」级别的额度/身份隔离**。这是 D-019 留的「后续补 session token」的坑，直接决定形态 B 能否真正隔离一次性任务的成本与权限。

### 3.6 进程生命周期兜底

子进程崩溃 / 卡死 / 被 kill 时，daemon 必须兜底 `complete`，否则 connector session 永远停在 in-progress。这与现状 [`agent-task.worker.ts`](app/backend/apps/agents/src/modules/agent-tasks/agent-task.worker.ts) 的 `withActivityAwareTimeout / withAbsoluteDeadline / waitForTaskCancellation` **同构**，只是对象从「opencode HTTP session」换成「本地子进程」：

1. 监听 `exit` 码 → 映射终态（0=succeeded，非 0=failed）；
2. 卡死探测 → `inactivityTimeoutMs` 内无输出 → `SIGTERM` → 超时 `SIGKILL`；
3. 崩溃兜底 → `finalize(handle, 'failed')` → `POST /complete { outcome: 'failed' }`；
4. 取消/超时 → `terminate(handle, reason)` → 回写队列状态。

### 3.7 分布式调度

seagull 自托管多实例，spawn 发生在「哪台机器」、stdout/stderr 如何回传、daemon 重启后子进程怎么办。openrig 的做法是 daemon **常驻 + owns 终端会话**（`tmux attach`），重启靠 systemd 保持 agent 会话存活（[Restore](https://openrig.dev/features/restore-reboot)）。Seagull 对齐为「调度器 + 执行器」模型（复用 agent-task 的 Redis 队列 + Worker 模式）：

```
Work Queue wake → ConnectorScheduler(选节点) → 目标节点的 Daemon Worker → spawn
                                            └─ daemon 重启后从 session 所有权表恢复子进程
```

---

## 4. 形态 C：旧 opencode 专线（退役路径）

现状唯一实现，但产品方向已转向 A/B：

```
agent-task Redis 队列 → AgentTaskWorker → AgentExecutorService
  → resolveExecutionRoute(channel=opencode)
  → OpencodeAgentExecutorEngine → OpenCodeAdapter(promptSession)
  → 常驻 opencode server 执行 → /event SSE 回传
```

退役要点：`resolveExecutionRoute` 里的 `channel=opencode` 判定、`OpencodeAgentExecutorEngine`、`OpenCodeAdapter` 的「推任务」语义，未来应统一收敛为「内建 runtime 走 `internal` connector（D-002）+ 外部工具走 A/B 形态」。旧 `opencode` 路径仅在「opencode 以 http-server 形态常驻」时保留为形态 A 的一种 `HarnessPreset.transport = 'http-own'`。

---

## 5. openrig 参照对照

| openrig 机制 | Seagull 对应（v2） | 状态 |
|---|---|---|
| daemon owns tmux session | `ConnectorDaemon` owns session 所有权表 | Seagull 待建 |
| daemon「打字」唤醒 agent | `ConnectorDaemon.wake()`（spawn-inject / http-push / terminal-type） | Seagull 待建 |
| `rig queue` + owner + history | `WorkItem`（D-030） | 基本对齐 |
| claim（pickup） | `POST /tasks/:taskId/claim`（§2.2） | Seagull 待建 |
| proof judges（`rig proof`） | 完成 = 验收人接受（D-028） | 对齐 |
| `rig exec`（finite runs） | `ConnectorDaemon.launch()`（形态 B） | Seagull 待建 |
| harness contract + preset | `ConnectorHarness` + `HarnessPreset`（§3.3） | Seagull 待建 |
| ACP / A2A delegate | `ConnectorTransport = ... | 'acp' | 'a2a'`（§3.4） | Seagull 待建 |
| seat handover（retiring/inheriting） | 岗位交接 + 记忆继承（D-006） | 对齐 |
| live activity（working/idle/waiting） | `ConnectorDaemon.probe()` | Seagull 待建 |
| stuck-work sweep | `ConnectorDaemon.sweepStalled()` + claim 租约 | Seagull 待建 |

**结论**：openrig 已证明「daemon 主动唤醒 + harness contract 接入任意 agent + claim/queue/验收」是可行且有成熟形态的。Seagull 的差异化不在「任务获取机制」本身，而在 openrig 没有的「**身份/记忆注入 + 成本感知 LLM Proxy 路由 + 评价反馈闭环**」。因此 Seagull 应在「任务获取 + 启动」这层**直接对齐 openrig 的 daemon / harness / queue 形态**，把精力放在自己的差异化能力上。

---

## 6. 关键数据结构与接口定义汇总

```ts
// 领取任务端点（形态 A，§2.2）
// GET  /connectors/sessions/:id/tasks              → TaskAcquisition[]
// POST /connectors/sessions/:id/tasks/:taskId/claim → ClaimResult

interface TaskAcquisition {
  taskId: string;
  type: 'requirement' | 'task';
  title: string;
  description: string;
  status: WorkItemStatus;
  wakeAt?: string;
  wakeEvent?: string;
}

interface ClaimResult { /* 见 §2.3：claim_granted/claim_refused/claim_waited + lease */ }

// daemon 组件（形态 B，§3.2）
interface ConnectorDaemon { /* 见 §3.2 */ }
interface LaunchInput { /* 见 §3.2 */ }
interface ConnectorProcessHandle { /* 见 §3.2 */ }

// harness 两层（§3.3）
interface HarnessPreset { /* 见 §3.3 */ }
interface ConnectorHarness { /* 见 §3.3 */ }
type ConnectorTransport = 'in-process' | 'http-own' | 'acp' | 'a2a';
```

---

## 7. 缺口清单

| 能力 | 现状 | 缺口 |
|---|---|---|
| 领取任务端点 | 无（接入协议 5 端点无 pull 任务） | `GET /tasks` + `POST /tasks/:taskId/claim` |
| claim 幂等/租约 | 无 | `claim_granted/refused/waited` + lease TTL + sweep |
| ConnectorDaemon | 无（D-008 只有一句话结论） | 常驻 daemon + wake + probe + sweep |
| ConnectorHarness / HarnessPreset | 无 | 两层 harness 契约（preset 快速接入 + contract 深度集成） |
| ACP / A2A transport | 无（仅自造 HTTP） | 标准协议 delegate 外部 agent |
| spawn 子进程 | 无（仅 opencode 连常驻 server） | cli-headless 形态的子进程拉起 |
| 连接信息注入 | opencode 用 username/password | 环境变量三件套 + 注入协议 |
| session 级隔离 | 无（仅 agent 级长期 key，D-019） | 实习生一次性任务的 session token / 额度隔离 |
| 分布式 daemon 调度 | opencode 多节点连接路由（非拉起） | 调度器 + 执行器 + 会话所有权恢复 |
| 事件归一 | 三套事件（runtime / agent-task / connector） | 统一事件 schema + 幂等 |

---

## 8. 落地步骤（建议顺序）

| 阶段 | 内容 | 前置 |
|---|---|---|
| P0 | 领取任务端点 + claim 租约（形态 A 的 `GET /tasks` + `claim` + sweep） | Work Queue 模块落地 |
| P1 | `ConnectorHarness` / `HarnessPreset` 契约 + registry | connectors 模块骨架 |
| P2 | `ConnectorDaemon` 常驻化 + wake/probe（先 http-push，后 terminal-type） | P1 |
| P3 | cli-headless spawn + 进程生命周期兜底（exit/超时/崩溃/取消） | P1/P2 |
| P4 | 分布式 daemon 调度（复用 Redis 队列 + Worker + 会话所有权恢复） | P2 |
| P5 | ACP / A2A transport 接入 | P1 |
| P6 | session token 级隔离（实习生一次性任务额度/身份） | D-019 后续 |
| P7 | 旧 opencode 专线收敛为 `HarnessPreset(transport='http-own')` | 内建 `internal` connector（D-002） |

---

## 9. Open Questions（仍未闭环）

1. **daemon 的归属与拓扑**：`ConnectorDaemon` 是 connectors 模块的常驻子进程，还是与 agent-task worker 合并？单实例 vs 多实例的会话所有权表如何同步（Redis？）？
2. **harness 第一版参考实现**：openrig 的 harness contract 先做哪个工具？建议 codex（CLI 成熟、有 `exec` 无头模式）作为 cli-headless 参考实现，opencode 作为 http-own 参考实现。
3. **session token 何时补**：D-019 明确第一版不做，但形态 B 的额度/身份隔离依赖它——是否第一版就接受「实习生共享 agent key」的妥协？
4. **wake 的触发口径**：`wakeEvent` 的「事件」具体是哪些（任务完成 / 阻塞解除 / 定时 / 人工）？daemon 如何订阅这些事件（复用 inner-message 的 Redis 事件流？）。
5. **进程输出的实时回传**：cli-headless 形态下，子进程的 token 增量是走 stdout JSONL（同 opencode 现状）还是直接走 `/events` 上报？两者如何避免重复计费？
6. **ACP/A2A 的优先级**：是否第一版就引入标准协议，还是先自造 HTTP 跑通再迁？openrig 证明 ACP/A2A 可行，但 Seagull 的「记忆注入 + 额度」是绑在 LLM Proxy 上的，标准协议能否承载这些副作用？
