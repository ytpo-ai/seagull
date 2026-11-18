# ROCK_DSH_WEB_REMOTE_API

> REQ-0090 实现第一步的契约调研结论：`dsh web`（DeepSeek Harness fork）的 HTTP/WS Remote API 如何作为「非子进程（常驻 server）」执行后端被外部进程调用。
>
> 范围：workspace/rock（DSH fork），只读源码调研。所有路径相对 `workspace/rock/`。核心协议为 **Typert**（`@deepseek-ai/dsh-typert-protocol`），传输为 **HTTP unary + WebSocket mux**，**不是** JSON-RPC 2.0（JSON-RPC 是另一条 SDK 子进程协议）。

## 1. 一句话结论

- **协议**：Typert。unary 走 `POST /api/<namespace>/<method>`（自定义 JSON envelope），流式方法走 `WS /api/remote.mux`（自定义 multiplexed 帧）。转发事件走同一条 mux 上的 `$events` 逻辑流 + `$events/result` unary 回执。
- **鉴权**：进程启动时生成 32 字节随机 launch token，只出现在 `dsh web` 打印的 URL（`.../?token=...`）。外部进程先 `GET /connect?token=...&interactions=answer|none` 换一个签名 v2 cookie，之后用该 cookie 走 HTTP + WS。该 cookie 对应 `owner` principal（全权限）。
- **建会话/派发/收结果/取消**：`session/create`、`session/prompt`、`session/follow`（或 `session/wait`）、`session/cancel`。
- **外部可复用性**：**没有**现成的 Node 端「连 web Host」的 Typert 客户端。浏览器端 `createWebConnectionRpc` + `RemoteStreamMuxClient` 是参考实现但绑定浏览器。`@deepseek-ai/dsh-sdk-client` 是**另一条协议**（spawn `dsh --profile sdk` 子进程 + stdio JSON-RPC），不能连 web Host。Rock adapter 必须自写一个很小的 HTTP/WS 传输（cookie jar + mux 帧编解码）。

## 2. 鉴权模型

- launch token：每进程一个 32 字节随机数，base64url 编码，存进程内 `WeakMap`。源码：`packages/host/authentication-token/src/browser-auth.ts:62-68`。
- token 只通过 `dsh web` 启动打印的入口 URL 暴露（`packages/bundle/web-app/src/index.ts:240-242`，打印 `dsh web: http://127.0.0.1:3080/?token=...`）。**没有 env / 文件 / CLI flag 出口**；非交互获取的唯一途径是抓 stdout 里的 URL。
- API 客户端路径：`GET /connect`（`auth:'anonymous'`），请求 `?token=<launchToken>&interactions=answer|none`（`interactions` 必须恰好一次）。成功后 mint v2 cookie（内含 `id: PeerId`），`302` 到 `./api/remote.mux`。源码：`packages/host/authentication-token/src/index.ts:62-79`、`browser-auth.ts:315-349`。
- cookie：名 `dsh-auth-<base64url(sha256(authority))>`，值 `v1|v2.<payload>.<hmac>`，`HttpOnly; SameSite=Strict`。客户端只需原样回传 `Set-Cookie` 值，不必自己算名字。源码：`browser-auth.ts:117-181`。
- 权限：`Principal` 只有 `{kind:'owner'}` 一种；`RemoteAccessService.decide()` 对 owner 直接放行。`/connect` 建的 API Peer 就是 owner。源码：`packages/typert/protocol/src/types.ts:455-458`、`packages/api/remote-access/src/index.ts:199-202`。
- 来源栅栏：请求须来自 loopback（或 `--trusted-host` 声明的 authority），拒绝 `sec-fetch-site: cross-site` 与异源 Origin。本机 loopback 场景用 `Host: 127.0.0.1:<port>` 即可。源码：`packages/client/connection/src/api-request-trust.ts:121-151`。

## 3. 传输与 wire 格式

- 默认绑定 `127.0.0.1:3080`；flag 族 `--host --port --public-url --trusted-host --tls-cert --tls-key --no-open`。
- 三路径：`POST /api/<ns>/<method>`（unary）、`WS /api/remote.mux`（流式 + 转发事件）、`GET /connect`（token→cookie）。

### unary envelope（HTTP POST，非 JSON-RPC）

请求 body：`{ type:'client-request', rpcId:'<uuid>', method:'session/create', payload:{ args:{...} } }`。响应：`{ type:'server-response', rpcId, result:{ ok:true, value:{...} } }` 或 `{ result:{ ok:false, error:{ code, message, details } } }`。`payload` 必须是**恰好一个 `args` 字段的纯对象**；endpoint 恰为两段 `namespace/method`。源码：`packages/client/connection/src/rpc.ts:80-95`、`packages/api/gateway/src/index.ts:348-355,1237-1249`。

### 流式 mux（WebSocket）

客户端→Host：`{type:'open', streamId, endpoint, payload}` / `{type:'item', streamId, value?}` / `{type:'end', streamId}` / `{type:'cancel', streamId}`。Host→客户端：`{type:'item'}` / `{type:'error', error:{code,message,details}}` / `{type:'end'}`。`open` 的 payload 仍是 `{args:{...}}`。文本帧 `socket.send(JSON.stringify(msg))`。源码：`packages/api/gateway/src/stream-protocol.ts:234-258`、`packages/api/gateway/src/client/stream-client.ts:139-185`。

### 转发事件通道

逻辑流端点 `$events` + unary 回执 `$events/result`。只有 owner 且 `interactions=answer` 能接 waterfall。对 rock adapter 而言 `session/follow`（流）就足够收结果，通常不必走 `$events`。

### 协议版本

**没有显式 wire 版本握手**；只有 cookie payload `version:1|2` 和 Remote 方法描述符 `version:1`。整个 Remote API 按仓库 AGENTS.md 属 **pre-stable**，endpoint 名与字段由 Typert 编译器生成，可能随版本更名/变更。

## 4. 会话/prompt/收结果/取消端点

（请求/响应字段定义在 `packages/api/session-controller/src/types.ts`，实现 `commands.ts`）

| 操作 | 端点 | 关键字段 | 响应 |
|---|---|---|---|
| 建会话 | `session/create`（unary） | `{ workspaceId? | cwd?, sessionId?, agentPreset? }`；`workspaceId` 与 `cwd` 互斥 | `{ sessionId, agentPreset? }` |
| 派发 prompt | `session/prompt`（unary） | `{ requestId, sessionId, mode:'queue'|'steer', content:[{type:'text',text}], clientTimeZone? }` | `{ accepted:true }` |
| 收历史（一次性） | `session/events`（unary） | `{ address:{kind:'session',sessionId}, throughSeq?, beforeSeq?, maxMessages?, turnWindow? }` | `{ records: SessionHistoryRecord[], hasMore, cursor }` |
| 收结果（流式，首选） | `session/follow`（stream） | `{ address, activate?:true, assistantStream?, maxMessages?, turnWindow? }`；首帧 snapshot，其后 event 帧 | 逐帧 `{type:'item'}` |
| 收结果（轮询，无 GUI 首选） | `session/wait`（unary，阻塞） | `{ sessionId, timeoutMs?(默认 30s), afterSeq?, maxMessages? }` | `{ reason:'idle'|'input-required'|'timeout', state:{cursor,active,running,queue,pendingInput}, output:{records,truncated} }` |
| 取消当前 turn | `session/cancel`（unary） | `{ sessionId }` | `{ accepted:true }`；`agent.cancel({kind:'user'},{keepInbox:true})`，不销毁会话 |

- **assistant 最终输出 = `assistant/message` 事件**（`history/controller.ts:126-143` 的 `assistantOutput` 只筛选 `event.type === 'assistant/message'` 且 surface append）。
- **turn 结束 = `turn/end` 事件**（`commands.ts:76` 用 `event.type === 'turn/end'` 找完成的 turn 前缀）。
- **结束会话（dispose/close/delete）没有等价 Remote 端点**。grep 全部 `@Remote` 无 `dispose/close/end/shutdown/terminate/stop`。会话生命周期由 Host 侧管理；rock 只能 `session/cancel`（停 turn）+ 让会话自然驻留（这正是「GUI 可见」的要求）。
- **dispose 不会关掉 Host 本身**：没有任何 Remote 方法能关闭 web Host。

## 5. 外部可调用性结论

### 最小可行路径（本机复用已运行的 `dsh web` Host）

1. 抓 token：启动 `dsh web`，从其 stdout 提取 `http://127.0.0.1:3080/?token=<T>`。
2. 换 cookie：`GET /connect?token=<T>&interactions=none`（无审批用 `none`；要响应 approval 用 `answer`），读 `Set-Cookie`。
3. 建会话：`POST /api/session/create`，`payload.args = { cwd:"<父工作区>" }`（或 `workspaceId`）。
4. 派发：`POST /api/session/prompt`，`payload.args = { requestId, sessionId, mode:'queue', content:[{type:'text',text}] }`。
5. 收结果（二选一）：轮询 `POST /api/session/wait`；或 `WS /api/remote.mux` 开 `session/follow` 流。
6. 取消：`POST /api/session/cancel`，`payload.args = { sessionId }`。
7. 结束：无端点，adapter 记录 sessionId 让其驻留共享 Host。

### 两条路对比

| | 本机复用 web Host（推荐） | 自己起 Host（SDK） |
|---|---|---|
| 形态 | 连已运行 `dsh web`，HTTP+WS | `dsh-sdk-client` spawn `dsh --profile sdk` 子进程，stdio JSON-RPC |
| 非子进程/常驻 server | ✅ | ❌（SDK 本身是子进程模型） |
| 会话可见性 | ✅ 落共享 Host，GUI 可见 | ❌ 独立 runtime，GUI 不可见 |
| 需自实现传输 | HTTP envelope + WS mux 帧 + cookie jar（小） | 无（SDK 封装），但协议完全不同 |

**结论**：REQ-0090 唯一可行路 = 本机复用 `dsh web` Host + 自实现 Typert HTTP/WS 传输。SDK 是子进程协议，不可用于连 web Host。

### 稳定契约 vs pre-stable 风险

- 已确认：`/api/*`、`/api/remote.mux`、`/connect` 三端点；unary envelope 与 mux 帧结构；`session/create|prompt|cancel|events|follow|wait|state` 方法名与字段；token→cookie 流程；owner 全放行。
- pre-stable 风险：整个 Remote API pre-stable、无 wire 版本协商；`$events`/`$events/result`、`session/control`、转发事件 allowlist 稳定性最低（应避免依赖）；token 只能 stdout 抓取。

### 需自实现的最小传输

1. `POST /api/<ns>/<method>` 的 fetch/http 客户端：拼 `client-request` envelope、校验 `server-response`、传 cookie。
2. `ws` 客户端连 `/api/remote.mux`：实现 open/item/end/cancel 发送与 item/error/end 接收、按 streamId 分派。
3. cookie 管理：`/connect` 换 cookie 后复用。

参考实现：`packages/client/connection/src/client/rpc.ts`、`packages/api/gateway/src/client/stream-client.ts`、`packages/api/gateway/src/stream-protocol.ts`。

## 6. 关键源码索引

| 主题 | 文件:行 |
|---|---|
| unary 信封 | `packages/client/connection/src/rpc.ts:80-95`、`rpc-host.ts:237-326` |
| HTTP 客户端 | `packages/client/connection/src/client/rpc.ts:31-78` |
| WS mux 帧 | `packages/api/gateway/src/stream-protocol.ts:234-258` |
| WS mux 客户端 | `packages/api/gateway/src/client/stream-client.ts:139-185` |
| token/cookie 生成 | `packages/host/authentication-token/src/browser-auth.ts:62-68,117-181,245-249` |
| `/connect` | `packages/host/authentication-token/src/index.ts:62-79`、`browser-auth.ts:315-349` |
| Session Remote 方法 | `packages/api/session-controller/src/index.ts:282-650` |
| Session 请求/响应类型 | `packages/api/session-controller/src/types.ts:267-649` |
| create/prompt/cancel 实现 | `packages/api/session-controller/src/commands.ts:120-159,321-387,526-540` |
| wait 实现 | `packages/api/session-controller/src/state/controller.ts:56-122` |
| SDK（不可复用，供对比） | `packages/sdk/client/src/client.ts` |

**尚未验证的推断**：模型级 stop reason 的具体字段位置（在 `assistant/attempt` 或 `assistant/message` 的 `data` 内，未在本包源码逐字段确认）；`session/follow` 的 `assistantStream:true` 帧在 Node 侧收流时的精确时序。若 REQ-0090 需要精确 stop reason，下一步读 `packages/llm`/`packages/core/agent` 的事件 `data` 定义补验。
