# Connector：ConnectorClient 与 ConnectorGateway（产品设计）

> 状态：✅ 已确认（认领模型 D-033 · 专属助理 D-035 · bot 管理 D-036）
> 日期：2026-11-15
> 关联：`POSITIONING.md`（定位）· `TEAM_AND_ROLE.md`（角色/职级）· `DECISIONS.md`（D-008/D-009/D-018/D-019/D-033/D-035/D-036）· `docs/technical/AGENT_CONNECTOR_PROTOCOL.MD` · `docs/technical/EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD`

---

## 1. 定位

Connector 是「Seagull 云端控制平面」与「本地执行」之间的**桥梁**，由两端组成：

- **ConnectorClient**：跑在个人电脑上的**员工工作台**，负责「以 seagull 注册的 agent 身份，调度本地的 agent 工具（Codex / Pi / DSH 等）执行任务，并把执行过程回流云端」。
- **ConnectorGateway**：跑在 Seagull 云端的**网关**，负责「接收员工工作台的上报、把任务反向推送到正确的员工工作台、下发认领关系」。

一句话：**Connector 解决「Seagull 的 agent 没有真实执行能力，真实执行发生在人类员工自己的电脑上」这件事。**

---

## 2. 核心概念

| 概念 | 含义 | 位置 |
|---|---|---|
| **agent bot** | Seagull 注册的 agent 成员（虚拟席位 / 岗位 / 角色），**没有真实执行能力** | 云端 |
| **人类员工** | 认领 agent bot 的团队成员，是 agent bot 的「执行者」 | 团队 |
| **认领（claim）** | 员工认领 agent bot，建立「bot ↔ 员工」绑定关系 | 云端 |
| **ConnectorClient** | 员工的工作台，承载认领的 agent bot | 个人电脑 |
| **绑定（binding）** | agent bot ↔ 本地工具（Codex/Pi/DSH）的映射，由员工配置 | 本地 |
| **agent 工具** | 真实执行引擎（Codex / Pi / DeepSeek Harness 等） | 本地 |
| **ConnectorGateway** | 云端网关，接收上报 + 反向推送 + 下发认领 | 云端 |

---

## 3. agent bot：虚拟席位

- Seagull 注册很多 **agent bot 成员**，它们代表「岗位 / 角色 / 席位」（如「前端工程师」「测试工程师」「产品经理」），**但本身没有执行能力**——不能自己跑代码、调工具。
- agent bot 是「谁该做这件事」的**身份**，不是「怎么把这件事做出来」的**执行器**。
- 执行能力来自**人类员工认领后，绑定到本地电脑上的真实 agent 工具**。

---

## 4. 人类员工与 agent bot 的关系：认领

日常工作中，团队内不同成员**认领**多个 agent bot 成员：

```
认领前：agent bot C 是「无人上岗的空席位」
认领后：员工 A 认领 agent bot C → agent bot C 出现在员工 A 的 ConnectorClient 上
```

**认领带来的关键等价关系**：

> **分配给 agent bot C 的任务 ⟺ 分配给认领 C 的员工 A。**

- 员工 A 成为 agent bot C 的「执行者」，用自己的 ConnectorClient 调度自己的 agent 工具去完成 C 的任务。
- 员工 A 可以在自己的 ConnectorClient 上配置「agent bot C 绑定 Codex 还是 Pi 还是其他」——**同一个 agent bot，由不同员工认领时，可以绑定不同的工具**。

**本地不连 Seagull Server 时**：员工可以在 ConnectorClient 上**自定义不同的 agent bot**（本地虚拟身份），并分别绑定不同的 agent 工具，实现本地调度闭环（不依赖云端认领）。

---

## 5. ConnectorClient：员工工作台

### 5.1 它是什么

ConnectorClient 是跑在员工个人电脑上的工作台，**与「人类员工」绑定**（不是与 agent bot 绑定）。一个员工的工作台承载多个认领的 agent bot。

### 5.2 它做什么（最小能力闭环）

| # | 能力 | 说明 |
|---|---|---|
| 1 | **认领 agent bot** | 同步云端认领关系到本地工作台 |
| 2 | **绑定工具** | 配置每个 agent bot 用 Codex / Pi / DSH 还是其他 |
| 3 | **调度执行** | 以 agent bot 的身份，spawn 对应工具执行任务 |
| 4 | **事件回流** | 接收工具执行过程，回流传给云端 |
| 5 | **LLM 路由云端（经 Rock 中转）** | 工具的模型调用 base_url 指向 Rock 内网转发端点（每 bot 独立路径），Rock 注入溯源后转发云端 Seagull |
| 6 | **本地委派** | agent 之间本地相互委派任务 |
| 7 | **本地自定义 agent bot** | 不连云端时，自定义 bot + 绑定工具，本地闭环 |
| 8 | **入职引导（专属助理）** | 新员工开账号即分配专属助理，引导安装工具/申请账号，过程可见（D-035） |

### 5.3 它不做什么

ConnectorClient **不做**记忆编排、成本路由、评价闭环——这些是 **Seagull Server（云端）** 的职责。ConnectorClient 是「瘦执行代理」，只负责「把身份落到本地、spawn 工具、回流事件」。

### 5.4 与员工 / agent bot 的关系（图示）

```
                    Seagull Server（云端）
   agent bot C ──────────────┐
   agent bot D ──────────────┼── 认领（claim）
   （虚拟席位，无执行能力）      │
                             ▼
            ┌────────────────────────────────────┐
            │  员工 A 的 ConnectorClient（本地）  │
            │  ├ agent bot C → 绑定 Codex        │
            │  ├ agent bot D → 绑定 Pi           │
            │  └ agent bot E → 绑定 DSH（自定义） │
            └────────────────────────────────────┘
                             │ 调度
                             ▼
            本地 agent 工具（Codex / Pi / DSH）——真实执行
```

### 5.5 ConnectorClient 的页面：Rock 控制台（信息架构）

Rock 控制台是 ConnectorClient 的 Web 界面，从 DSH 默认「对话」形态重构为「运维观测 + 专属助理引导」形态。左侧一级导航（按 order）：

| order | 面板 | 面板 id | 承载插件 | 作用 |
|---|---|---|---|---|
| 0 | 概览（默认落地） | `rock-overview` | `rock-tasks` | 按 bot 分栏：任务 + 是否运行中 |
| 10 | Agent Bot 管理 | `rock-bots` | `rock-bot-manager` | 三来源统一清单 + 绑定 + 锁定（D-036） |
| 20 | 数据状态查询 | `rock-observability` | `rock-observability` | 本地 session 轮数/步数/token |
| 30 | 工具识别 | `rock-tools` | `rock-tool-inventory` | 本机已装 agent 工具探测 |
| 40 | 任务 | `rock-tasks` | `rock-tasks` | 云端 `work_items` 队列（只读） |
| — | 插件管理 | — | `ui-plugin-manager`（保留） | 系统能力 |

> 注：需求阶段曾以 `rock-overview`/`rock-task-manager` 命名两个插件，实现时合并为一个 `rock-tasks` 包承载「概览 + 任务」两个面板；本文以代码为准。

**移除的能力**：agent 会话/聊天、工作区/会话浏览、自动化任务、插件市场、团队/子代理（面向「人工对话」，与「运维观测」定位不符）。session 事件管线（`session-query`/`session-stats`/`session-persistence`）保留，供「数据状态查询」读取。

**专属助理入口**：新员工加 connector key 后进入专属助理引导，走 DSH 原生会话 UI（收敛为「与专属助理的对话」），见 D-035。

**与 §5.2 能力闭环的对应**：概览/任务 ↔ #1/#4（认领/事件回流可见化）、Agent Bot 管理 ↔ #2/#7（绑定/本地自定义）、专属助理会话 ↔ #8（入职引导）、工具识别 ↔ #3 前置（探测可绑定工具）。

---

## 6. ConnectorGateway：云端网关

### 6.1 它是什么

ConnectorGateway 是 Seagull 云端的入口，负责「云 ↔ 本地」的协作通道。它**不承担执行**，只做控制面的「接收 + 分发」。

### 6.2 它做什么

| # | 能力 | 说明 |
|---|---|---|
| 1 | **接收上报** | 接收员工工作台回传的事件 / usage |
| 2 | **反向推送任务** | 把分配给 agent bot 的任务，推送到认领该 bot 的员工工作台 |
| 3 | **下发认领关系** | 把「bot ↔ 员工」认领关系同步给对应员工工作台 |
| 4 | **任务路由** | 任务 owner=agentBotId → 解析到认领员工 → 推到其 ConnectorClient |

### 6.3 它不做什么

ConnectorGateway 不 spawn 进程、不调度工具、不做记忆编排 / 成本路由 / 评价闭环——这些分别属于本地 ConnectorClient 和云端 Seagull Server 的其它能力。

---

## 7. 典型工作流

### 7.1 云端任务 → 员工工具执行（连云端）

```
1. 云端 Seagull 把任务分配给 agent bot C
2. 查认领关系 → agent bot C 由员工 A 认领
3. ConnectorGateway 反向推送任务到员工 A 的 ConnectorClient
4. 员工 A 的 ConnectorClient 查绑定 → agent bot C 绑定 Codex
5. ConnectorClient spawn Codex，以 agent bot C 的身份执行
6. Codex 的 LLM 调用 base_url 指向 Rock 内网转发端点 → Rock 注入溯源（agentBotId/employeeId/relayed）→ 转发云端 LLM Proxy（记忆注入 + 额度 + 路由）
7. 执行过程事件回流 ConnectorClient → 上报云端 → 记忆整理 + 评价
```

### 7.2 本地 standalone（不连云端）

```
1. 员工 A 在 ConnectorClient 自定义 agent bot E
2. 绑定 agent bot E → DSH（或 Codex / Pi）
3. 本地下发任务给 agent bot E
4. ConnectorClient spawn 绑定工具执行
5. 事件本地落库（SQLite 缓冲），本地 Web GUI 可见结果
```

---

## 8. 与既有文档的关系

- **产品定位**（`POSITIONING.md`）：本设计是「Seagull 是 Agent 控制平面」在「执行链路」上的具体落地——控制平面不做执行，执行由员工工作台 + 本地工具完成。
- **团队与角色**（`TEAM_AND_ROLE.md`）：agent bot 对应「岗位/角色」，人类员工认领 = 「上岗」；实习生（D-008）= 一次性临时拉起外部工具。
- **接入协议**（`AGENT_CONNECTOR_PROTOCOL.MD`）：5 步协议（sessions/context/chat/events/complete）不变，本文补的是「任务从哪来、谁启动执行、身份如何落到本地」。

**已确认的认领模型决策（D-033）**：

1. **排他性**：一个 agent bot 不能被多个员工同时认领。
2. **生命周期**：员工离线不解除认领关系。
3. **稳定性**：agent bot 长期绑定固定员工，换人需显式交接。
4. **工具独占性**：每个 agent bot 独立会话，不与其他 bot 共享工具会话。
5. **是否可认领（REQ-0279）**：bot 可配置 `claimable`（默认 true）；`claimable=false` 禁止认领，仅管理员可在管理页编辑。
6. **是否可解绑（REQ-0279）**：非管理员创建的 bot 默认由创建者绑定（`boundBy='creator'`）且不可解除；认领 bot 一旦产生会话历史即不可解绑，只能走工作交接；`canUnbind/unbindBlockers` 为实时派生属性。
