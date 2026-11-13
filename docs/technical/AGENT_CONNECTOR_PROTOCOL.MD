# Agent 接入协议（AGENT CONNECTOR PROTOCOL）技术设计

> 版本：v1（设计稿，未实施）
> 日期：2026-11-13
> 范围：`apps/agents` 对外接入层 —— Agent Connector SPI + LLM Proxy 端点 + SDK 事件上报
> 关联决策：`docs/product/DECISIONS.md` D-001 / D-002 / D-003 / D-008 / D-009 / D-018 / D-019 / D-020
> 关联产品：`docs/product/POSITIONING.md`、`docs/product/TEAM_AND_ROLE.md`、`docs/product/MEMORY.md`

---

## 0. 一页纸概览

Seagull 通过**三条通路**把外部 agent 工具（Pi / OpenCode / Codex / Kimi Work 等）接入，让它们「以某个 seagull agent 的角色」执行任务，并在此过程中：

1. **感知角色**（拉取身份 + 记忆 + 注入层）；
2. **用 Seagull 的渠道与 LLM 通信**（LLM Proxy，带额度/路由/记忆注入）；
3. **回传全量细节**（SDK 事件：上下文 / 工具调用 / usage / 执行轨迹）。

```
通路 1：连接/上下文   ──  HTTP REST（绑定角色、拉取角色上下文）
通路 2：LLM 调用      ──  OpenAI-compatible /v1/chat/completions（零改造，base_url 指向 Seagull）
通路 3：事件上报      ──  HTTP POST 事件（SDK 深度接入）
```

核心约束：**内建 runtime（D-002）与外部工具走同一套 `AgentConnector` 接口**——接口传输无关，内部走进程内调用、外部走 HTTP。

---

## 1. 核心概念

| 概念 | 含义 |
|---|---|
| **Connector** | 一类外部 agent 工具的适配器（`opencode` / `pi` / `codex` / `internal`…），实现统一 `AgentConnector` 接口 |
| **Session** | 一次「外部工具以某角色执行」的绑定会话，承载 agentId / scenario / 启动配置 |
| **Agent API Key** | 每个 seagull agent 的长期凭证，外部工具填在 `api_key`，Seagull 据此解析 agentId（D-019） |
| **角色绑定** | 外部工具本身无身份，执行时「以某个 seagull agent 的角色」上场（D-009） |
| **场景 scenario** | 决定上下文注入层集合（`chat` / `meeting` / `plan` / `inner-message`…，D-016） |

---

## 2. 三条通路总览

```
外部 agent 工具（Pi / OpenCode / Codex / Kimi Work）              Seagull
─────────────────────────────────────────────────────────────────────────
① 连接·绑定角色
   POST /connectors/sessions
   { connectorType, agentId, scenario, startConfig }
        ────────────────────────────────────────────►  建 session，绑定 agentId/角色
                                                         ← sessionId + RoleContext + 启动配置

② 拉取角色上下文（D-003 主动拉取兜底）
   GET /connectors/sessions/:id/context
        ────────────────────────────────────────────►  identity + memory + 注入层

③ LLM 调用（零改造：base_url 指向 Seagull）
   POST /v1/chat/completions
   Authorization: Bearer <agent-api-key>
        ────────────────────────────────────────────►  鉴权→渠道→额度→记忆注入
                                                         →模型路由→转发上游→回收 usage

④ SDK 事件上报（深度接入）
   POST /connectors/sessions/:id/events
        ────────────────────────────────────────────►  落 action-logs / usage → 抽取/评价

⑤ 结束
   POST /connectors/sessions/:id/complete
        ────────────────────────────────────────────►  触发记忆整理 + 行为评价
```

---

## 3. Agent Connector SPI

### 3.1 接口定义（传输无关）

```ts
// apps/agents/src/modules/connectors/contracts/agent-connector.interface.ts

export type ConnectorTransport = 'http' | 'in-process';

export interface AgentConnector {
  readonly id: string;              // 'opencode' | 'pi' | 'codex' | 'internal' | ...
  readonly transport: ConnectorTransport;

  /** ① 创建会话：外部工具以某 agent 角色启动 */
  createSession(input: CreateSessionInput): Promise<SessionInfo>;

  /** ② 拉取角色上下文（身份内核 + 记忆 + 注入层） */
  getContext(sessionId: string): Promise<RoleContext>;

  /** 启动执行（内部 connector 直接跑；外部 connector 由工具侧自行驱动） */
  startExecution?(input: ExecutionInput): Promise<ExecutionResult>;

  /** 订阅事件流（内部 connector 用；外部走 HTTP 事件上报，见 §6） */
  subscribeEvents?(sessionId: string, onEvent: (e: ConnectorEvent) => void): Promise<void>;

  /** ⑤ 结束会话 */
  completeSession(sessionId: string): Promise<void>;
}
```

### 3.2 关键数据结构

```ts
export interface CreateSessionInput {
  connectorType: string;        // 'opencode' | 'pi' | 'codex' | 'internal'
  agentId: string;              // 绑定的 seagull agent（角色）
  scenario: string;             // 'chat' | 'meeting' | 'plan' | 'inner-message' | ...
  /** 上下文注入启动配置（D-016）：覆盖场景默认 */
  startConfig?: {
    enabledLayers?: string[];   // 本次额外启用
    disabledLayers?: string[];  // 本次放弃
  };
  model?: { providerId: string; modelId: string };  // 可选：显式指定渠道/模型
}

export interface SessionInfo {
  sessionId: string;
  agentId: string;
  connectorType: string;
  scenario: string;
  /** 本次实际启用的上下文层（已按启动配置 + 场景默认解析） */
  contextLayers: string[];
}

export interface RoleContext {
  agentId: string;
  roleCode: string;
  tier: 'core_kernel' | 'manager' | 'executor' | 'intern';
  identity: string;             // 身份内核（D-014 分级）
  memory: string;               // 记忆注入块（按 D-015 scope 过滤）
  contextLayers: string[];      // 本次启用层
  model: { providerId: string; modelId: string };  // 渠道 + 模型（含职级→档位路由结果）
  skills: string[];             // 继承的 skill
}
```

### 3.3 内建 vs 外部

| | 内建 connector（`internal`） | 外部 connector |
|---|---|---|
| transport | `in-process`（直接方法调用） | `http`（走 §4/§5/§6 的 REST） |
| 事件回传 | `subscribeEvents` 进程内 | HTTP POST 上报 |
| LLM 调用 | 进程内 `ProxyService` | 走 `/v1/chat/completions` 端点 |
| 参考实现 | 现有 runtime（D-002 降级） | 现有 `opencode` 模块 |

---

## 4. 连接生命周期（5 步）

```mermaid
sequenceDiagram
  participant EXT as 外部工具
  participant CON as Connectors 模块
  participant AG as Agents 服务
  participant PROXY as LLM Proxy
  participant MEM as 记忆编排层

  EXT->>CON: ① POST /connectors/sessions
  CON->>AG: 校验 agentId + tier + 场景
  CON->>CON: 解析注入层（启动配置→场景默认→全局默认）
  CON->>MEM: 组装 RoleContext（identity + memory + skills）
  CON-->>EXT: sessionId + RoleContext

  EXT->>CON: ② GET /connectors/sessions/:id/context
  CON-->>EXT: 刷新后的 RoleContext

  loop 执行期间
    EXT->>PROXY: ③ POST /v1/chat/completions (Bearer agent-key)
    PROXY->>PROXY: 鉴权→渠道→额度→记忆注入→模型路由
    PROXY->>PROXY: 转发上游
    PROXY-->>EXT: 流式/非流式结果
    PROXY->>PROXY: 回收 usage → agent_messages
    EXT->>CON: ④ POST /connectors/sessions/:id/events
    CON->>MEM: 落 action-logs → 触发记忆抽取/评价
  end

  EXT->>CON: ⑤ POST /connectors/sessions/:id/complete
  CON->>MEM: 记忆整理 + 行为评价
```

---

## 5. LLM Proxy 端点

### 5.1 端点规格

```
POST /v1/chat/completions
Authorization: Bearer <agent-api-key>
Content-Type: application/json

请求体：OpenAI-compatible chat completions 格式（兼容主流 agent 工具的 base_url 配置）
响应：OpenAI-compatible（支持流式 SSE）
```

### 5.2 鉴权（Agent API Key，D-019）

- 每个 seagull agent 生成一个**长期 API Key**，加密存储（复用 `EncryptionUtil`，同 Provider 的 `apiKeyCiphertext` 模式）。
- Key → agentId 映射；失效/轮换即 `revoke`。
- 与既有 **Project API Key** 分层：Project Key = 项目级网关认证；Agent Key = agent 级代理鉴权。

### 5.3 处理流水线（8 步）

| # | 步骤 | 说明 |
|---|---|---|
| 1 | 鉴权 | `agent-api-key` → agentId（查 agents） |
| 2 | 会话归属（可选） | 若带 session 标识，绑定 session（会话级额度/记忆，后续版本） |
| 3 | 渠道解析 | agent 的 model/channel → `Provider`（解密 apiKey，D-013） |
| 4 | 额度校验 | agent 的 token 额度（D-001 成本治理） |
| 5 | 记忆注入 | 按 D-003/D-016 把身份 + 记忆块拼进 messages（cache-friendly，静态前缀） |
| 6 | 模型路由 | 成本感知：复杂度 → 模型档位（D-009 职级联动） |
| 7 | 转发上游 | 复用现有 `ProxyService`（openai-compatible/anthropic/gemini adapter） |
| 8 | usage 回收 | usage → `agent_messages` + usage 聚合 + 触发事件 |

> **额度控制与模型路由的详细规则**（额度周期/档位表/复杂度判定/覆盖方式）见 `docs/technical/LLM_PROXY_ROUTING_AND_QUOTA.MD`，本文档只定义端点与流水线骨架。

### 5.4 记忆注入落点（D-003）

- **自动注入为主**：proxy 在第 5 步自动把记忆块拼进请求（外部工具无需感知）。
- **主动拉取兜底**：外部工具可走 `GET /connectors/sessions/:id/context` 主动拉取（供不走 proxy 的工具）。
- 注入格式遵循 `MEMORY.md` §7：静态 → 动态、记忆在尾部、固定前缀，保证 prefix cache 不失效。

---

## 6. SDK 事件上报协议

### 6.1 传输

```
POST /connectors/sessions/:id/events
Authorization: Bearer <agent-api-key>

请求体：单条事件 或 批量事件数组（建议批量，减少往返）
幂等键：eventId（同 id 重复上报去重）
```

### 6.2 事件 schema（四类，D-020）

```ts
// 通用结构
interface ConnectorEvent {
  eventId: string;            // 幂等键
  sessionId: string;
  type: string;               // 见下表
  timestamp: string;          // ISO
  payload: Record<string, unknown>;
}

// ── session.* 生命周期 ──
{ type: 'session.start' }     // payload: { agentId, scenario, connectorType }
{ type: 'session.complete' }  // payload: { outcome, summary? }

// ── llm.* 模型调用 ──
{ type: 'llm.request' }       // payload: { model, providerId, messageCount, toolCount? }
{ type: 'llm.usage' }         // payload: { model, tokens:{input,output,reasoning,cacheRead,cacheWrite}, cost }
{ type: 'llm.routed' }        // payload: { requestedModel, routedModel, reason }  // 成本路由结果

// ── tool.* 工具调用 ──
{ type: 'tool.call' }         // payload: { toolId, args, stepId? }
{ type: 'tool.result' }       // payload: { toolId, ok, error?, outputSummary }

// ── step.* 步骤里程碑 ──
{ type: 'step.start' }        // payload: { stepId, title }
{ type: 'step.complete' }     // payload: { stepId, outcome, score? }
{ type: 'run.complete' }      // payload: { outcome, score?, summary }
```

### 6.3 事件去向

| 事件 | 去向 |
|---|---|
| `llm.usage` | usage 聚合（`agent_messages` + 快照） |
| `tool.call` / `tool.result` | `action-logs`（工具调用轨迹，供评价/skill 总结） |
| `step.complete` / `run.complete` | 触发记忆抽取（D-010 编排层） |
| `run.complete` | 触发行为评价（`agent_run_scores`） |

---

## 7. TS SDK 形态（薄封装）

```ts
// @seagull/agent-sdk（薄封装 HTTP 通路，DX 优先）
import { SeagullClient } from '@seagull/agent-sdk';

const seagull = new SeagullClient({ baseUrl, agentApiKey });

// ① 绑定角色启动
const session = await seagull.sessions.create({
  connectorType: 'opencode',
  agentId: 'agent-xxx',
  scenario: 'plan',
});

// ② 拉取角色上下文
const ctx = await session.getContext();

// ④ 上报事件
await session.emit({ type: 'tool.call', payload: { toolId: 'web-search', args: {} } });

// ⑤ 结束
await session.complete({ outcome: 'success' });
```

> SDK 只是 HTTP 的便捷封装，不承载任何业务逻辑；无 SDK 的语言直接调 REST 即可。

---

## 8. 与现有代码的映射 + 缺口

| 能力 | 现状 | 缺口 |
|---|---|---|
| Connector SPI | `opencode` 模块硬编码（adapter + execution service） | 抽象统一 `AgentConnector` 接口 + registry |
| 连接/上下文 | opencode 有 session + prompt | 通用 `POST /connectors/sessions` + `GET /context` |
| LLM Proxy 转发 | `ProxyService`（3 适配器 + 流式 + usage） | 对外端点 `/v1/chat/completions` + 鉴权 + 额度 + 路由 + 注入 |
| 事件上报 | opencode `subscribeEvents` → runtime 事件 | 统一四类事件 schema + HTTP POST 端点 + 幂等 |
| Agent API Key | 无（仅有 Project API Key） | agent 级 Key 生成/存储/校验/轮换 |
| 内建 connector | 现有 runtime（独立链路） | 改造为 `internal` connector（D-002） |

---

## 9. 落地步骤（建议顺序）

| 阶段 | 内容 | 交付物 |
|---|---|---|
| P0 | Agent API Key 生成/校验 + Connector SPI 接口 + registry + `internal` connector（内建 runtime 适配） | 内建 agent 走 SPI |
| P1 | LLM Proxy 对外端点（鉴权→渠道→额度→注入→转发→usage）+ 记忆注入 | 外部工具零改造接入 LLM |
| P2 | `POST /connectors/sessions` + `GET /context`（角色绑定 + 上下文拉取） | 外部工具感知角色 |
| P3 | SDK 事件上报端点 + 四类事件 schema + 幂等 | 全量细节回传 |
| P4 | 薄 TS SDK | DX 提升 |

> 详细规则（额度策略 / 模型路由档位表 / 复杂度判定）见「改造细节点 ② LLM Proxy 细节」。
