# 外部 Agent 拉起与任务获取（EXTERNAL AGENT LAUNCH & TASK ACQUISITION）技术设计

> 版本：v6（认领模型：agent bot 虚拟席位 + 人类员工认领 + 本地工具绑定）
> 日期：2026-11-14
> 范围：ConnectorClient 的最小能力闭环与「基于 DSH 改造」的实现映射
> 关联决策：`docs/product/DECISIONS.md` D-008 / D-009 / D-018 / D-019 / D-028 / D-030
> 关联文档：`docs/technical/AGENT_CONNECTOR_PROTOCOL.MD` · `docs/technical/WORK_QUEUE.MD` · `docs/product/TEAM_AND_ROLE.md`
> 外部参照：DSH（subagent-codex/acp/dsh-sdk、llm seam、可替换 agent-loop、preset）

---

## 0. 定位：ConnectorClient 是「人类员工的工作台」

**核心产品模型（v6 新增）**：Seagull 注册了很多 **agent bot 成员（虚拟席位）**，它们**没有真实执行能力**。日常工作中，团队内的人类员工**认领（claim）**多个 agent bot 成员——认领后，该 agent bot 就出现在这名员工的 ConnectorClient 上。

因此：

- **ConnectorClient 与「人类员工」绑定**，不是与 agent bot 绑定。一个员工的工作台承载多个认领的 agent bot。
- **任务分配链**：任务分配给 agent bot C ⟺ 分配给认领 C 的员工 A ⟹ 由 A 的 ConnectorClient 调度「C 绑定的本地工具」执行。
- **工具绑定在本地配置**：员工 A 在自己的 ConnectorClient 决定 agent bot C 绑定 Codex / Pi / DSH 还是其他。
- **本地 standalone**：不连 Seagull Server 时，员工可**自定义 agent bot + 绑定不同工具**，实现本地调度闭环。

---

## 1. 认领模型（Seat Claim Model）

### 1.1 三层关系

```
┌─────────────────────────────────────────────────────────────┐
│ ① Seagull Server（云端）                                     │
│   agent bot A / B / C / D ...   （虚拟席位，无执行能力）        │
│                                                              │
│ ② 认领关系（云端）                                            │
│   员工 A 认领 agent bot C、D                                   │
│                                                              │
│ ③ ConnectorClient（员工 A 的工作台，本地）                    │
│   agent bot C → 绑定 Codex                                    │
│   agent bot D → 绑定 Pi                                       │
│   （standalone 下可自定义 agent bot E → 绑定 DSH）            │
└─────────────────────────────────────────────────────────────┘
```

| 概念 | 含义 | 位置 |
|---|---|---|
| **agent bot** | Seagull 注册的虚拟席位（身份/角色/岗位），**无执行能力** | 云端 |
| **认领（claim）** | 员工认领 agent bot，建立「bot ↔ 员工」绑定 | 云端 |
| **ConnectorClient** | 员工的工作台，承载认领的 agent bot | 本地 |
| **绑定（binding）** | agent bot ↔ 本地工具（Codex/Pi/DSH）映射 | 本地 |
| **agent 工具** | 真实执行引擎 | 本地 |

### 1.2 任务分配链

```
云端任务 → owner = agentBotId
  → 查认领关系 → employeeId
  → 员工的 ConnectorClient（出站长连接）
  → 查工具绑定 → toolType（codex/pi/dsh）
  → 本地 spawn 对应工具 → 执行 → 事件回流云端
```

### 1.3 数据结构

```ts
/** 认领关系（云端 Seagull） */
interface SeatClaim {
  agentBotId: string;    // Seagull 注册的 agent bot
  employeeId: string;    // 认领的员工
  claimedAt: string;
}

/** 工具绑定（本地 ConnectorClient） */
interface ToolBinding {
  agentBotId: string;    // 认领的 agent bot（或本地自定义 bot）
  toolType: 'codex' | 'pi' | 'dsh' | 'claude-code' | 'acp' | ...;
  toolConfig: Record<string, unknown>;
}
```

---

## 2. ConnectorClient 能力边界（做 / 不做）

### 2.1 做（最小闭环）

| # | 能力 | 说明 |
|---|---|---|
| 1 | **认领 agent bot 席位** | 同步云端认领关系到本地工作台 |
| 2 | **绑定 agent bot ↔ 工具** | 本地配置每个 bot 用 Codex/Pi/DSH 还是其他 |
| 3 | **spawn 工具 + 事件回流** | 按绑定 spawn 外部工具，接收事件回流云端 |
| 4 | **换掉 agent loop** | 不自己「call model 思考」，委派给外部工具 |
| 5 | **LLM 路由云端（经 Rock 中转）** | 外部工具 LLM 调用 base_url 指向 Rock 内网转发端点，Rock 注入溯源后转发云端（D-034） |
| 6 | **本地委派** | agent 之间本地相互委派 |
| 7 | **本地自定义 agent bot** | standalone 下自定义 bot + 绑定工具 |

### 2.2 不做（Seagull Server 职责）

记忆编排 / 成本路由 / 评价闭环。本地 SQLite 仅作事件缓冲 + 离线补传。

---

## 3. 部署拓扑：员工工作台

```
个人电脑（员工 A 工作台）                         云端（Seagull Server）
┌─────────────────────────────────────┐        ┌───────────────────────────────┐
│ ConnectorClient（基于 DSH 改造）     │        │ agent bot 注册表 + 认领关系     │
│  ├ agent bot C → Codex（subagent）  │        │ ConnectorGateway               │
│  ├ agent bot D → Pi（subagent）     │──WSS──►│ LLM Proxy（记忆+额度+路由）      │
│  ├ agent bot E → DSH（本地自定义）  │ 出站    │ Work Queue（任务 owner=bot）     │
│  └ 事件回流（缓冲 + 上报）           │        │ Memory / Evaluation            │
│                                     │        │ 反向推送任务                   │
│ 外部工具 LLM 调用 ───────────────────┼────────┼──► 云端 LLM Proxy（base_url）  │
└─────────────────────────────────────┘        └───────────────────────────────┘
```

**LLM 流向（D-034，经 Rock 中转）**：外部工具（Codex/Pi）→ base_url 指向 Rock 内网转发端点 → Rock 注入溯源（agentBotId/employeeId/relayed）→ 云端注入记忆/额度/路由 → 转发上游。

---

## 4. 基于 DSH 改造：DSH + 3 插件 + 1 配置

### 4.1 能力 → DSH 包 → 改造方式

| ConnectorClient 能力 | DSH 现成包 | 改造方式 |
|---|---|---|
| spawn Codex | `subagent-codex` | ✅ 直接用 |
| spawn Claude Code | `subagent-claude-code` | ✅ 直接用 |
| spawn Pi / 任意 ACP agent | `subagent-acp` | ✅ 直接用 |
| spawn DSH 本身 | `subagent-dsh-sdk` | ✅ 直接用 |
| 事件回流 | `core/session` | ✅ 直接用 + 上报插件 |
| 换 agent loop | `core/agent-loop`（可替换） | 🟡 委派器化 |
| LLM 路由云端 | `llm/`（adapter seam） | 🟡 插件① cloud-llm-adapter |
| **认领 + 绑定** | `preset`（多 agent 条目） | 🟡 插件② seagull-identity（§4.2） |
| 本地委派 | `tool-subagent` + `team` | ✅ 直接用 |
| 云端出站上报 | 无 | 🟡 插件③ gateway-reporter |

### 4.2 插件② seagull-identity 的「认领 + 绑定」落地

一个员工工作台 = DSH 的**多个 agent 条目**（cordis.yml 的 `agents: []`），每个条目对应一个认领的 agent bot 席位，并绑定一个 subagent provider：

```yaml
# 员工 A 的 ConnectorClient（DSH preset）
- name: '@deepseek-ai/dsh-agent-loop'
  config:
    agents:
      - id: agent-bot-C                 # 认领的 Seagull agent bot C
        provider: seagull-cloud         # 插件①：LLM 走云端
        # seagull 身份扩展（插件②）：
        #   seagullAgentBotId: agent-bot-C
        #   seagullEmployeeId: employee-A
        # 绑定工具：subagent-codex（由「绑定配置」决定）
      - id: agent-bot-D                 # 认领的 agent bot D
        # 绑定工具：subagent-acp（Pi）
      - id: agent-bot-E                 # standalone 本地自定义 bot
        # 绑定工具：subagent-dsh-sdk
```

- **认领** = 从云端同步 `SeatClaim` 列表，为每个 `agentBotId` 生成一个 agent 条目。
- **绑定** = 每个 agent 条目的「执行后端」指向某个 subagent provider（codex/acp/dsh-sdk）。
- **本地自定义** = 无 `SeatClaim` 时，本地直接声明 agent 条目 + 绑定工具。

### 4.3 「换掉 agent loop」= 委派器化（同 v5）

保留 agent-loop 作调度骨架，唯一工具是 `tool-subagent`（委派给 Codex/Pi），agent-loop 自己不 call model。

### 4.4 三个新插件 + 一个配置

```
ConnectorClient = DSH（web profile）
  ├─ 插件① cloud-llm-adapter    —— ctx.llm 路由到云端 LLM Proxy
  ├─ 插件② seagull-identity     —— 认领关系同步 + agent bot ↔ 工具绑定
  ├─ 插件③ gateway-reporter     —— session 事件出站上报 + 反向推送接收
  ├─ 插件④ rock-llm-relay       —— 外部工具 LLM 内网转发端点 + 溯源注入（D-034）
  └─ 配置   agent-loop 委派器化   —— 不 call model，委派外部工具
```

---

## 5. 三种形态总纲（v6 收敛）

| 形态 | 谁发起 | 启动方式 | ConnectorClient 角色 |
|---|---|---|---|
| **A. 长驻外部工具「以角色执行」** | 员工工作台调度 | 认领 bot → 绑定工具 → 委派 subagent | 员工工作台 |
| **B. 临时拉起（实习生）** | 本地 / 云端推送 | 一次性 spawn 工具 | 员工工作台 |
| **C. 旧 opencode 专线** | seagull 内建 runtime | HTTP 推给同机 opencode | 退役 |

- 形态 A/B 都通过「认领 bot → 绑定工具 → subagent 委派」承接。
- 云端 `ConnectorGateway` 只做「接收上报 + 反向推送 + 认领关系下发」。

---

## 6. 缺口清单

| 能力 | DSH 现状 | 仍需开发 |
|---|---|---|
| spawn Codex/Pi/DSH/Claude Code | ✅ subagent 系列 | 无 |
| 事件回流 | ✅ core/session | 插件③ gateway-reporter |
| 换 agent loop | 🟡 可替换 | 委派器化配置 |
| LLM 路由云端 | 🟡 llm seam | 插件① cloud-llm-adapter |
| **认领关系同步 + 工具绑定** | 🟡 preset 多 agent 条目 | 插件② seagull-identity |
| 本地委派 | ✅ tool-subagent + team | 无 |
| 本地自定义 agent bot | 🟡 preset 支持 | 插件②（standalone 分支） |
| 领取任务端点 + claim 租约 | 无 | 云端新开发 |
| 云端 ConnectorGateway | 无 | 云端新开发 |
| session 级隔离 | 无 | session token（D-019 后续） |

**结论：基于 DSH 改造后，ConnectorClient 开发量 = 3 插件（cloud-llm-adapter / seagull-identity / gateway-reporter）+ 1 配置（委派器化）+ 云端 ConnectorGateway + 认领/领取端点。** 其余复用 DSH。

---

## 7. 落地步骤

| 阶段 | 内容 | 复用 DSH |
|---|---|---|
| P0 | 最小验证：`subagent-codex` spawn Codex + 事件回流 | ✅ 全部复用 |
| P1 | 插件② seagull-identity：认领同步 + 工具绑定（多 agent 条目） | preset 复用 |
| P2 | 插件① cloud-llm-adapter | llm seam 复用 |
| P3 | agent-loop 委派器化 | agent-loop/subagent 复用 |
| P4 | 插件③ gateway-reporter | 新开发 |
| P5 | 云端 ConnectorGateway + 认领/领取端点 + claim 租约 | 云端新开发 |
| P6 | session token 隔离 | D-019 后续 |

---

## 8. Open Questions

1. **认领的粒度与互斥**：一个 agent bot 是否只能被一个员工认领（排他），还是可多人认领？排他时「认领」是云端原子操作，冲突如何仲裁？
2. **认领的持久化**：认领关系存云端（Mongo）还是本地？员工离线时认领关系如何缓存、如何续期/释放？
3. **多 bot 共享工具 vs 独占工具**：员工工作台上多个 agent bot 绑定同一个 Codex 实例，还是每个 bot 独立 Codex 会话？DSH 的 subagent 是「每次委派新子 agent」还是「常驻会话」？
4. **任务的「bot → 员工」路由时机**：任务在云端入队时就把 owner 从 bot 解析成员工，还是推送到员工工作台后再解析到具体工具？前者的认领关系必须在云端实时可查。
5. **standalone 自定义 bot 与云端 bot 的冲突**：本地自定义的 agent bot E 若与云端某 bot 同名/同 id，如何避免身份混淆？
6. **session token 何时补**：实习生额度/身份隔离依赖 D-019 后续 session token。
7. **subagent-codex 事件粒度**：回流事件是否够细，能否满足云端评价/记忆需要？
