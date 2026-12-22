# Bot 会话鉴权与 Token 门禁技术设计（BOT_SESSION_AUTH_TOKEN_GATE）

> 本文统一沉淀 PLAN-0303 及前置 REQ-0227 所实现的「bot 身份 / 会话指纹 / MCP 工具门禁 / 项目访问能力」四块机制，按 **bot 全局 vs 项目专属**、**会话场景 A/B/C**、**LLM 路径 vs MCP 路径** 三个维度交叉说明。权威实现以代码为准。

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | BOT_SESSION_AUTH_TOKEN_GATE（文件名即标识） |
| 关联 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 关联 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md)（PLAN-0303） |
| 关联 Requirement | [REQ-0245](../requirement/REQ-0245_RELAY_MCP_TOKEN_GATE.md)、[REQ-0246](../requirement/REQ-0246_SEAGULL_MCP_RELAYED_AUTH.md)、[REQ-0247](../requirement/REQ-0247_EXPLICIT_TOKEN_REGISTER_SESSION_INFO.md)、[REQ-0248](../requirement/REQ-0248_TOKEN_BINARY_PROVISION.md)、[REQ-0249](../requirement/REQ-0249_BOT_TOKEN_INSTALL_DEPLOY_ABSOLUTE_PATH.md)、[REQ-0227](../requirement/REQ-0227_RELAY_SESSION_FINGERPRINT.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-f1257bed-f058-4270-9ab2-f048f8520307 |
| 状态 | done |
| 创建日期 | 2026-12-19 |
| 最后更新 | 2026-12-19 |

## 1. 背景与目标

执行器（DSH / Codex / OpenCode 等）的 MCP 与 LLM 请求原来**只带 agent key（`sk-agent-*`）直连 seagull**。agent key 只能证明「我是哪个 bot」，证明不了「我是哪个会话 / 是否激活了 bot 身份」，于是任何未激活 bot 身份的会话也能调用 bot 工具；且这类会话不落 seagull、云端无从校验。

目标是把「工具/项目能力可用」绑定到「token 已验签登记」，且不修改执行器内核，全部落在 **rock relay + MCP 配置 + seagull 鉴权层**：

1. **签名工具 `seagull-bot-token`**：为任意会话生成 `[SEAGULL-BOT-AUTH v1 ...]` 标记（HMAC 签名，不携带 key）。
2. **relay 会话指纹**：执行器不带会话 id 时，由 relay 按请求内容派生稳定 id `rock-relay-{uuid}` 并注入 `x-rock-session-id`。
3. **relay MCP 门禁**：MCP 改走 relay，工具调用须先经 `seagull_register_bot_session` 显式注册，随后按 `botSessionAuth` 查登记表放行。
4. **项目访问能力**：项目专属 bot 的 token 用项目 `botAuthKey` 签名，relay 验签确认「本会话有权访问该项目」；全局 bot 用默认 key 证明 bot 身份。

## 2. 总体架构与信任边界

```text
执行器（DSH / Codex / OpenCode）
   │  LLM base_url →  http://127.0.0.1:4090/v1/bots/{botNo}{/messages|/responses|/chat/completions}
   │  MCP url      →  http://127.0.0.1:4090/v1/bots/{botNo}/mcp   （Authorization: Bearer <relay key>）
   ▼
rock-llm-relay（:4090，loopback）
   │  · 入站鉴权：relay key（sk-rock-*）
   │  · LLM 路径：指纹派生会话 → 项目 token 门禁 → 注入溯源/会话头 → 转发云端
   │  · MCP 路径：拦截注册工具 → 查 token 登记表 → 原样透传云端
   │  · 落盘：relay-sessions / relay-session-auth / relay-session-info 三张本地 JSON
   ▼
seagull 云端（agents 服务）
   │  · LLM：llm-proxy（provenance.rockSessionId 归并会话）
   │  · MCP：mcp.controller relayed 鉴权 + mcp.service 剥离 botSessionAuth
   ▼
ToolExecutionService（工具实现，无感知 botSessionAuth）
```

**信任边界（关键）**：

- **token 不含 key**：marker 只有 HMAC 签名，签名 key 只在 `.seagull/project.json`（本地）与 relay 的项目 auth 存储，永不外泄、不打印。
- **seagull 不重新验签 token**：seagull 只信任 relay 的验签结果（connector key + `x-seagull-relayed: true` + `x-seagull-agent-bot-id` 所有权校验）。token 随 MCP body 透传到 seagull 后由 `callTool` 剥离，不落库。
- **全局 bot 默认 key 是公开常量**（`sk-proj-` + 64 个 `0`），因此全局 token 只证明「bot 身份」（防不了伪造），但全局 bot 本就无项目范围；MCP 门禁仍要求显式注册并绑定到路由 bot。
- **不修改执行器内核**：门禁全部落在 relay + MCP 配置 + seagull 鉴权层。

## 3. 核心组件

### 3.1 `seagull-bot-token`（签名生成）

- 位置：`rock/packages/rock/exec_tools/seagull-bot-token/`（Go 源码 + 6 套 OS/arch 预编译 bin，随 Rock 仓提交）。
- 安装点：`~/.cache/seagull/bin/seagull-bot-token`（Windows `%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`）。部署技能 `rock-deploy-bot-{dsh,codex,opencode}.md` 做 check-then-install（`test -x` 缺失才复制）；身份 skill 用**绝对路径**调用（DSH bot 会话 `bash -c` 非交互非 login，不做 PATH 注入）。
- 命令行：`seagull-bot-token --bot <no> --session-id <agentSessionId> [--agent-name <agentName>]`（另有 `--version`）；`--session-id` 必填。
- 行为：
  1. 从当前目录**向上**查找 `.seagull/project.json`；找到 → 读 `projectId` + `botAuthKey`。
  2. 找不到 → 退化为**全局 bot**：`projectId=''` + 默认 key `sk-proj-` + 64 个 `0`，不再非 0 退出。
  3. 生成 marker（见 §4.1），stdout 只输出一行 marker；**永不打印 key**。
- 校验：`--bot` 必填（`[A-Za-z0-9][A-Za-z0-9._-]{0,63}`）；`--agent-name` 可选（`[A-Za-z0-9][A-Za-z0-9._-]{0,31}`，执行器名如 `dsh`/`codex`/`opencode`）；`--session-id` 必填（`[A-Za-z0-9][A-Za-z0-9._:-]{0,127}`），均防注入 `]`/`|`/空白。

### 3.2 `rock-llm-relay`（LLM 分支 + MCP 分支 + 落盘 store）

- 入口 `parseRelayRoute` 解析 `/v1/bots/{botNo}{pathSuffix}[?query]`；`pathSuffix === '/mcp'` 走 MCP 分支，否则走 LLM 分支。
- 入站鉴权：`Authorization: Bearer <relay key>` 或 `x-api-key: <relay key>`；失败 401 不写日志。
- 依赖的解析器（插件注入）：
  - `resolveAgentBotId(routeKey)`：工号（`B0004`）→ 云端 agent-bot id。
  - `resolveBotScope(agentBotId)` → `{ projectId?, no? }`（空 projectId = 全局 bot）。
  - `resolveProjectAuth(projectId)` → `{ projectId, enabled, botAuthKey? }`。
  - `resolveEmployeeId` / `resolveConnectorKey` / `connectorClientId`。

#### 3.2.1 LLM 路径（转发 + 项目 token 门禁）

1. `relayModelInfo` 解析 body：取首条 user 消息 + 请求 model 算 `fingerprint`，取首条 assistant 回复算 `replyHash`，统计 `messageCount`，并把 `model` 换成 `seagull-relay` 占位（云端按 bot 绑定路由）。
2. `sessionForFingerprint` 派生/复用会话 id（见 §4.3 指纹映射）。
3. `evaluateProjectTokenGate` 判定放行/拒绝（见 §5）。
4. 放行 → `forward` 注入 connector key + 溯源头 + 会话头，转发 `${cloudBaseUrl}/v1/bots/{agentBotId}{pathSuffix}`，SSE 透传回执行器。

#### 3.2.2 MCP 路径（注册 + 查登记表 + 透传）

- 拦截 `tools/call` 且 `params.name === 'seagull_register_bot_session'`：验签后写 auth 表与 info 表（`rock-session-id` 优先复用该 token / `agentSessionId` 已绑定的会话，其次取调用方会话头，缺省新建），本地返回 200，**不转发云端**（见 §4.2）。返回文本包含 `[x-rock-session-id=<id>]`、`botSessionAuth` 标记与「上下文压缩时保留本次工具调用输入输出」提示。
- `tools/list`：转发云端后，把 `seagull_register_bot_session` 注入返回的 `tools` 数组（让执行器可发现并调用注册工具）。
- 其它 `tools/call`：取 `params.arguments.botSessionAuth`，查 auth 表；命中放行、未命中 403 `bot_session_auth_required`。
- 转发 `forwardMcp`：目标 `${cloudBaseUrl}/api/v1/mcp`，**body 原样透传**（含 `botSessionAuth`），注入 connector key + 溯源头（`x-seagull-agent-bot-id` / `x-seagull-connector-client-id` / `x-seagull-relayed: true` / `x-seagull-llm-source: llm-relay` / 可选 `x-seagull-employee-id`）。

#### 3.2.3 落盘 store（`store.ts`）

三张本地 JSON 持久化（`RelayStore`，启动 `load()`、变更后 `persist()` 原子写 tmp+rename，TTL 24h，FIFO 淘汰，见 §4.4）：

| 文件 | 键 | 值 |
|------|----|----|
| `relay-sessions.json` | `fingerprint` | `DerivedSession[]` |
| `relay-session-auth.json` | `botSessionAuth`（token 串） | `SessionAuthEntry` |
| `relay-session-info.json` | `rock-session-id` | `SessionInfoEntry` |

### 3.3 Seagull MCP（relayed 鉴权 + 剥离）

- `mcp.controller.resolveAuth`：`sk-agent-*` → agent key 路径；否则若 `x-seagull-relayed: true` → relayed 路径（connector key 解析 employee + `x-seagull-agent-bot-id` 经 seat-claim 校验归属 + agent active）。
- `mcp.service.callTool`：`arguments` 顶层取 `botSessionAuth` 后删除，其余参数交给 `ToolExecutionService.executeTool`（不重新验签，信任 relay）。
- `tool-registry.service`（REQ-0252）：`toMcpTool` / `getToolInputContract` 向工具 inputSchema 注入 `botSessionAuth`（可空、不 required），让 agent 按 schema 看到该字段；`callTool` 仍剥离。

## 4. 数据模型与算法

### 4.1 marker 与签名（`[SEAGULL-BOT-AUTH v1 ...]`）

```text
[SEAGULL-BOT-AUTH v1 project=<projectId> bot=<no> agentName=<agentName> agentSessionId=<sessionId> ts=0 sig=<hex>]
```

- 负载：`<projectId>|<botNo>|<agentName>|<sessionId>|<ts>`（项目 id 与 agent 名可为空；`sessionId` 必填；全局 bot `project=` 空）。
- 签名：`sig = HMAC-SHA256(key, payload)`，小写 hex（64 字符）。
  - 项目 bot：`key = project.botAuthKey`（来自 `.seagull/project.json`）。
  - 全局 bot：`key = "sk-proj-" + "0"*64`。
- `ts`：固定 `0`（不写时间），同一会话重复生成得到同一个 marker；校验端把 `ts=0` 视为无时间戳（不过期），旧版带真实时间戳的 marker 仍按 TTL 24h + 时钟容忍 ±5min 校验。
- 解析正则（relay 侧）：`\[SEAGULL-BOT-AUTH v1 project=([^\s\]]*) bot=([^\s\]]+) agentName=([^\s\]]*) agentSessionId=([^\s\]]*) ts=(\d+) sig=([0-9a-fA-F]{64})\]`。

对应类型 `ProjectTokenClaim = { projectId, botNo, agentName, sessionId, ts, sig, raw }`（`raw` 为整行 marker，作为 token 登记键）。

### 4.2 登记表条目

| 类型 | 字段 | 用途 |
|------|------|------|
| `SessionAuthEntry` | `{ sessionId, rockSessionId?, botNo, projectId, createTs, tokenFrom }` | MCP 门禁（token 键；已去 `isProjectAuthValidated`）；`tokenFrom` 记 token 发现来源；`rockSessionId` 记注册工具绑定的会话 id |
| `SessionInfoEntry` | `{ sessionId, botNo, projectId, createTs, isProjectAuthValidated }` | LLM 项目合规缓存 + `x-session-id` 补头（rock-session-id 键） |
| `DerivedSession` | `{ sessionId: 'rock-relay-<uuid>', replyHash?, maxMessageCount, createdAt }` | 指纹派生会话（fingerprint 键） |
| `SessionBinding`（内存） | `{ validated, projectId?, sessionId?, pendingRequests }` | 项目 token 验签内存缓存（`agentBotId\0sessionKey` 键） |

`isProjectAuthValidated = projectId.length > 0`：仅项目 bot 的 token 走真实项目 key 验签；全局 bot（projectId 空）走默认 key，记为 false。

`tokenFrom ∈ { mcp, messages }`：`mcp` = 经 `seagull_register_bot_session` 显式注册；`messages` = LLM 路径扫消息发现。auth 表对同一 token **先到先得**（首次登记的来源不再被后续路径覆盖）。

### 4.3 会话指纹映射 `rock-relay-{uuid}`（REQ-0227）

执行器经 relay 调 LLM 不携带会话 id。relay 派生稳定 id：

- **指纹**：`fingerprint = sha256(首条 user 消息 + "\n" + 请求 model)`（会话内每请求不变）。
- **二级匹配**：`replyHash = sha256(首条 assistant 回复)`；请求带回复后按 `(fingerprint, replyHash)` 匹配。
- **水位**：尚无回复时按 `messageCount >= maxMessageCount` 判续；否则新会话（`maxMessageCount` 随响应 +1 估一）。
- **id**：`rock-relay-${randomUUID()}`，派生即落 `relay-sessions.json`，重启后同一指纹仍映射同一 id。
- **上下文字段优先**：请求上下文出现属于当前 bot/项目的 `[x-rock-session-id=<id>]`（由注册工具结果写入）时，直接沿用该 id，不再用变化后的首条消息派生新会话；用于上下文压缩后的会话延续。

`x-rock-session-id`（`PROVENANCE_HEADERS.sessionId`）语义：

- `rockSessionId = x-rock-session-id header ?? fingerprint 派生 id`。
- 出站 `x-rock-session-id` 透传该值（gateway 对 `/v1/*` 透传 → llm_logs.rockSessionId / 会话归并主键）。
- 出站 `x-session-id` **忽略入站值**，用 info 表绑定的 `agentSessionId` 覆写，未命中兜底 `body.sessionId`。
- `x-conversation-id` 语义独立，原样透传。

### 4.4 淘汰参数

| 项 | 值 |
|----|----|
| 登记/auth/info TTL | 24h（`DEFAULT_SESSION_AUTH_TTL_MS`） |
| token 生命周期 | `ts=0` 不过期；旧版真实时间戳按 24h + skew 5min |
| marker 扫描窗口 | 前 30 条消息文本（`projectTokenScanMessages`） |
| 项目 bot 宽限请求 | 7 次（`projectTokenGraceRequests`，内存态，不落盘） |
| auth 表上限 | 2000（FIFO 淘汰最旧） |
| info 表上限 | 2000 |
| 派生指纹上限 | 2000；单指纹下会话代数上限 50 |
| session binding 上限 | 2000 |

## 5. 按场景鉴权矩阵

### 5.1 三种会话场景（A/B/C，定义见 ARCHITECTURE §10）

| 场景 | 启动方式 | bot 身份 |
|------|---------|---------|
| A | Rock 派发任务（`rock-tasks.runTask` 拉起 session） | ✅（`agentBotId` + `bot-{no}` 身份 skill） |
| B | 主动发起：激活 `bot-{no}` 身份 skill + 选该 bot 渠道 | ✅ |
| C | 主动发起：只选该 bot 渠道、不激活身份 skill | ❌（纯 LLM 中转） |

### 5.2 LLM 路径门禁（`evaluateProjectTokenGate` 判定顺序）

1. 命中内存 `SessionBinding`（validated）→ 放行（带绑定 projectId / sessionId）。
2. `rockSessionId` 有 info 条目（`relay-session-info.json`）→ 放行 + 补 `x-session-id`（**免扫 marker**）；`rockSessionId` 依次来自上下文 `[x-rock-session-id=...]` 标记、入站 header、请求指纹派生。
3. 扫描前 30 条消息找 marker → 验签通过 → 写 info 表 + auth 表（`tokenFrom: messages`）+ binding → 放行。
4. 无 marker：
   - **全局 bot**（`projectId` 空）→ 放行（`!isProjectBot → allowed`）。
   - **项目 bot** 无身份 skill → 拒绝 `project_token_required`。
   - **项目 bot** 有身份 skill → 宽限计数（`pendingRequests` ≤ 7 放行，超限拒绝）。

### 5.3 全局 bot vs 项目专属 bot

| 维度 | 全局 bot（`projectId` 空） | 项目专属 bot（`projectId` 非空） |
|------|---------------------------|--------------------------------|
| token 签名 key | 默认 key `sk-proj-`+64 个 0 | 项目 `botAuthKey`（`.seagull/project.json`） |
| marker `project=` | 空 | 项目 id |
| LLM 无 token | 放行（纯中转） | 有身份 skill → 宽限 7 次；无 → 拒绝 |
| LLM 带 token | 校验（默认 key）+ 声明 bot 身份 | 校验（项目 key），`isProjectAuthValidated=true` |
| MCP 工具 | 仍需生成 token + `seagull_register_bot_session` 注册，随后按 auth 表放行 | 同左（token 用项目 key 签） |
| 派发约束 | 可派全局 + 任意项目任务（派项目任务时 ensureProjectFile 确保项目文件就位，身份 skill 生成 token 声明工作项目） | 只能本项目任务（派发前归属校验）；botAuthKey 不可读 → `rock-tasks` 不拉起 session |
| 项目访问能力来源 | 无（可声明 `project=` 空，不绑定具体项目） | token 的 `projectId` 必须等于 bot 绑定项目，否则 `token project does not match bot project` |

### 5.4 MCP 工具可用性（与 bot 归属无关，只看登记）

- 工具可用 = **auth 表里有对应 `botSessionAuth` 条目**（由 `seagull_register_bot_session` 显式注册写入 `tokenFrom: mcp`，或 LLM 扫消息写入 `tokenFrom: messages`）。
- 全局 bot 同样走「生成 token（默认 key + `project=` 空）→ 注册 → 调工具带 `botSessionAuth`」流程。
- 未登记即调工具 → 403 `bot_session_auth_required`；注册 token 非法 → 401 `bot_session_auth_invalid`。
- 注册工具本地闭环（不转发云端），验签逻辑与 LLM 门禁一致（`verifyProjectClaims`）。

### 5.5 项目访问能力的验证链路（项目专属助理）

1. `rock-tasks.launchSession` 前：专属 bot（`projectId` 非空）且 `resolveProjectAuth` 无 key → **不拉起 session**。
2. relay LLM/MCP 门禁：`verifyProjectTokenClaim` 校验 `claim.botNo === 路由 bot`、`claim.projectId === bot 绑定 projectId`、`resolveProjectAuth(projectId).botAuthKey` 存在、HMAC 匹配。
3. 无 key（`project auth key unavailable`）/ 跨项目 / 过期 / 签名不符 → 拒绝。

## 6. 关键流程时序

### 6.1 场景 A：Rock 派发任务（项目专属 bot）

```text
Rock 派发（rock-tasks）
  → 归属校验（本项目任务）→ ensureProjectFile（项目文件就位）→ 拉起 session（绑 agentBotId + 身份 skill）
  → 首条提示词要求「先激活 bot-{no} 身份 skill」
执行器激活身份 skill → seagull-bot-token 生成 marker（项目 key）→ 调 MCP seagull_register_bot_session 显式注册（tokenFrom=mcp；同时写 session-info 并返回 `[x-rock-session-id=<id>]` 与会话保留提示）
执行器调 LLM → relay(:4090)/v1/bots/{botNo}/messages
  → 上下文含 `[x-rock-session-id=...]` 时沿用该 id，否则指纹派生 rockSessionId=rock-relay-<uuid> → 扫到 marker（身份 skill stdout 进会话）→ 验签（项目 key）
  → 写 relay-session-info[rockSessionId] + relay-session-auth[token]（tokenFrom=messages）+ binding → 注入 x-rock-session-id / x-session-id
  → 转发云端 Proxy（connector key + 溯源头）
后续 LLM 请求 → 命中 info 表 → 免扫 marker 放行 + 补 x-session-id
执行器调 MCP → relay/v1/bots/{botNo}/mcp
  → tools/call 带 botSessionAuth → 查 auth 表（已由身份 skill 显式注册）
  → 命中放行 → 透传云端 /api/v1/mcp（relayed 鉴权）→ 剥离 botSessionAuth → 工具执行
```

### 6.2 场景 B：主动发起（身份 skill 生成 + 显式注册）

```text
执行器激活 bot-{no} 身份 skill
  → 身份 skill 第 1~6 步：取 agent-session-recording 会话 id
  → seagull-bot-token --bot <no> --agent-name <name> --session-id <id> 生成 marker（stdout 进会话，供 LLM 门禁扫描）
  → 调 MCP seagull_register_bot_session { botSessionAuth: marker } → relay 验签写 auth 表
后续工具调用 → 带 botSessionAuth → relay 查 auth 表放行
（生成 token 前的若干次 LLM 请求由宽限 7 次覆盖）
```

### 6.3 场景 C：只选渠道、不激活身份 skill

```text
项目专属 bot：relay LLM 门禁无 marker、无身份 skill → 401 project_token_required；无 MCP 工具
全局 bot：LLM 放行（纯中转）；无 token → 无 auth 表条目 → MCP 工具调用被拒
```

## 7. 接口契约

### 7.1 marker 契约

见 §4.1。`sig = HMAC-SHA256(key, "<projectId>|<botNo>|<agentName>|<sessionId>|0")`；`--session-id` 必填，`--agent-name` 缺省空字符串。

### 7.2 relay MCP 注册工具 `seagull_register_bot_session`

- `tools/list` 注入定义：
  - `name: seagull_register_bot_session`
  - `inputSchema: { type: object, properties: { botSessionAuth: { type: string } }, required: ['botSessionAuth'] }`
- `tools/call` 本地处理（不转发）：验签成功返回 `{ jsonrpc:'2.0', id, result: { content:[{type:'text',text:'bot session registered …'}], isError:false } }`；`text` 还包含 `[x-rock-session-id=<id>]`、`botSessionAuth` 标记与上下文压缩保留提示，id 对应 session-info 同步写入，后续 LLM 请求凭该标记沿用会话。

### 7.3 MCP 门禁错误码（relay）

| HTTP | code | 含义 |
|------|------|------|
| 403 | `bot_session_auth_required` | `tools/call` 未带已登记 token |
| 401 | `bot_session_auth_invalid` | 注册 token 验签失败 |

### 7.4 LLM 项目 token 拒绝码（relay）

| code | 含义 |
|------|------|
| `project_token_required` | 项目 bot 未提供 token（无身份 skill 或宽限耗尽） |
| `project_token_invalid` | token 无效/过期/签名不符/跨项目/无 key |

### 7.5 出站溯源 / 会话头（relay → 云端）

- `x-seagull-agent-bot-id` / `x-seagull-connector-client-id` / `x-seagull-relayed: true` / `x-seagull-llm-source: llm-relay` / 可选 `x-seagull-employee-id`、`x-seagull-project-id`。
- 会话头：`x-rock-session-id`（rock 会话）、`x-session-id`（info 绑定 agentSessionId 覆写，兜底 body.sessionId）、`x-conversation-id`（透传）。

## 8. 边界与约束

1. **不修改执行器内核**：门禁全部落在 relay + MCP 配置 + seagull 鉴权层；执行器只需改 MCP `url`/`Authorization`（指向 relay）与 provider base_url。
2. **token 无 key、seagull 不存**：marker 只含签名；seagull 不重新验签、不落库，只在 `callTool` 剥离 `botSessionAuth`；同时把 `botSessionAuth` 注入工具 inputSchema（可空、不 required，见 REQ-0252）供 agent 按契约传参。
3. **全局默认 key 公开**：全局 bot 的 token 只证明 bot 身份（不防伪造），符合「全局 bot 无项目范围」的定位；不得把全局默认 key 用于任何项目级授权。
4. **三张表均为 Rock 本地 JSON**，非 seagull DB；TTL/FIFO 淘汰避免无限增长；`projectTokenGraceRequests` 与 `SessionBinding` 为内存态不落盘。
5. **token 发现来源可追溯**：auth 表（`SessionAuthEntry`）用 `tokenFrom` 记录 token 发现来源——`mcp`（`seagull_register_bot_session` 显式注册）或 `messages`（LLM 路径扫消息）；同一 token **先到先得**，后续路径不覆盖来源。LLM 扫消息在写 info 表的同时也会写 auth 表（`tokenFrom: messages`），使会话消息里的 token 无需再显式注册即可供 MCP 使用；显式 MCP 注册仍是确定性更高的主路径（不受 30 条扫描窗口 / 顺序耦合影响）。
6. **压缩后的会话延续依赖模型保留注册结果**：注册工具返回的 `[x-rock-session-id=<id>]` 与提示需留在上下文摘要中；relay 只接受对应 session-info 属于当前 bot/项目的标记，匹配不到时仍回退现有指纹/宽限逻辑。
7. **存量执行器需重部署**：MCP `url` 从直连 seagull 改为 relay `/v1/bots/{no}/mcp`、key 改 relay key 后门禁才生效。
8. **DSH bot 会话 shell 特殊性**：`bash -c` 非交互非 login，身份 skill 用绝对路径调用 `seagull-bot-token`，不依赖 `command -v`/PATH。

## 9. 关联文档

- Plan：[BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md)（PLAN-0303）、[BOT_PROJECT_PERMISSION_PLAN](../plan/BOT_PROJECT_PERMISSION_PLAN.md)（PLAN-0301）、[ROCK_LLM_SESSION_ID_PASSTHROUGH_PLAN](../plan/ROCK_LLM_SESSION_ID_PASSTHROUGH_PLAN.md)
- 需求：[REQ-0245](../requirement/REQ-0245_RELAY_MCP_TOKEN_GATE.md) / [REQ-0246](../requirement/REQ-0246_SEAGULL_MCP_RELAYED_AUTH.md) / [REQ-0247](../requirement/REQ-0247_EXPLICIT_TOKEN_REGISTER_SESSION_INFO.md) / [REQ-0248](../requirement/REQ-0248_TOKEN_BINARY_PROVISION.md) / [REQ-0249](../requirement/REQ-0249_BOT_TOKEN_INSTALL_DEPLOY_ABSOLUTE_PATH.md) / [REQ-0227](../requirement/REQ-0227_RELAY_SESSION_FINGERPRINT.md)
- 技术：[SEAGULL_MCP_SERVER_CONTRACT.MD](./SEAGULL_MCP_SERVER_CONTRACT.MD)（MCP 端点契约）、[LLM_LOG_FORWARD_LOG.MD](./LLM_LOG_FORWARD_LOG.MD)（§7 relay 会话 id 补全）
- 架构：[ARCHITECTURE.md](../architecture/ARCHITECTURE.md) §10（Bot 会话场景与身份能力）
