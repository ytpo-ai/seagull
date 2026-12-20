---
name: rock-runner-detection-service-debug
description: 专属助理调试执行器（dsh / opencode）的「服务通信」通道：定位常驻 Host、按源码验证过的 Typert 协议跑 token→cookie→session 全链路冒烟，定位并修复 wire 格式、凭据、答案提取等问题。
category: debugging
tags:
  - rock
  - assistant
  - connector
  - dsh
  - opencode
  - detection
  - service-debug
metadata:
  author: opencode
  version: "0.1.0"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: medium
---

# 执行器服务通信通道调试（dsh / opencode）

你是员工工作台的专属助理。当用户让你「调试」某个执行器（`dsh` / `opencode`）时，目标是**调通 Rock 与外部工具的「服务通信」通道**（常驻 daemon/server），**不是**拉起一次性 CLI 子进程。**一切以源码为准，不要凭记忆猜协议**。

## 1. 先定位连接信息（最易错，别想当然）

按下面的顺序确定「连哪个 Host、用什么凭据」，不要从环境变量瞎推导：

1. **`ROCK_DSH_REMOTE_URL` / `ROCK_DSH_REMOTE_TOKEN` 这两个环境变量代码并不读取**，它们只是文档提示文本。真正取值路径是：
   - 优先：`rockToolInventory.connectionConfig('dsh')` 里用户持久化的 `{ url, token }`（面板「配置」按钮写入 `.rock/tool-connections.json`）。
   - 回退：`subagent-dsh-remote` 插件配置 `baseUrl`（默认 `http://127.0.0.1:3080`）与 `token`。
2. **本会话自己的 Host 不是目标**：当前会话的 `DSH_WEB_URL`（例如 `127.0.0.1:3087`）≠ 要被委派的常驻 Host（例如 `127.0.0.1:3080`）。别用 `DSH_WEB_URL` 推导连接地址。
3. **探测常驻 Host**：`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3080/`。返回 `401` 表示 Host 存活且要求认证；连接拒绝表示没起来。
4. **发现文件只属于 opencode**：`~/.local/state/opencode/service.json` 是 opencode 的（url + password），`dsh` 没有发现文件，token 只能来自配置或用户提供。

## 2. 协议速查（源码验证过的形态）

参考实现：`packages/subagent/subagent-dsh-remote/src/client.ts`；网关解析：`packages/api/gateway/src/index.ts` 的 `remoteRequest` / `assertExactArguments`。

### 2.1 换 cookie

```
GET /connect?token=<launchToken>&interactions=none
```

- 成功：`302` + `Set-Cookie: dsh-auth-*`（取第一个 `name=value`，原样回传）。
- 失败：错误 token / 无 token → `401`。

### 2.2 API 调用（unary）

```
POST /api/<namespace>/<method>
body = { type: "client-request", rpcId: "<uuid>", method: "<ns>/<method>", payload: { args: { request: { ... } } } }
```

**铁律：所有 session 方法的参数都包在 `args.request` 里**。即 `payload.args` 必须是 `{ request: { ... } }`，不能是扁平的 `{ sessionId: ... }`——否则网关报 `gateway/arguments-invalid`。

### 2.3 四个端点

| 端点 | `request` 字段 | 返回 |
|---|---|---|
| `session/create` | `{ cwd?, agentPreset?, workspaceId?, sessionId? }` | `{ sessionId, agentPreset? }` |
| `session/prompt` | `{ requestId, sessionId, mode: 'queue'\|'steer', content: [{type:'text',text}], clientTimeZone? }` | `{ accepted: true }` |
| `session/wait` | `{ sessionId, timeoutMs? }` | `{ reason: 'idle'\|'input-required'\|'timeout', output: { records, truncated } }` |
| `session/cancel` | `{ sessionId }` | `{ accepted: true }` |

### 2.4 提取答案（路径易错）

`session/wait` 的 `output.records` 里，找最新的 `assistant/message` 事件，从 **`data.message.content`** 提取 text 块（是 `data.message.content`，不是 `data.content`）。join 换行后即答案。

## 3. 端到端冒烟（nonce 验证）

用**唯一 nonce** 字符串（如 `PONG-<随机>`）作为 prompt 内容，验证最终答案与派发内容**精确匹配**，排除缓存/幻觉：

```sh
BASE=http://127.0.0.1:3080
TOKEN=<用户提供的 launch token>

# 1) 换 cookie
COOKIE=$(curl -s -D - -o /dev/null "$BASE/connect?token=$TOKEN&interactions=none" \
  | grep -i '^set-cookie:' | sed 's/^[Ss]et-[Cc]ookie: //' | cut -d';' -f1)

# 2) create
RID=$(uuidgen)
SESSION=$(curl -s -X POST "$BASE/api/session/create" \
  -H "cookie: $COOKIE" -H 'content-type: application/json' \
  -d "{\"type\":\"client-request\",\"rpcId\":\"$RID\",\"method\":\"session/create\",\"payload\":{\"args\":{\"request\":{\"cwd\":\"<工作区>\"}}}}")

# 3) prompt（nonce）
NONCE="PONG-$(uuidgen)"
curl -s -X POST "$BASE/api/session/prompt" \
  -H "cookie: $COOKIE" -H 'content-type: application/json' \
  -d "{\"type\":\"client-request\",\"rpcId\":\"$(uuidgen)\",\"method\":\"session/prompt\",\"payload\":{\"args\":{\"request\":{\"requestId\":\"$(uuidgen)\",\"sessionId\":\"$SESSION_ID\",\"mode\":\"queue\",\"content\":[{\"type\":\"text\",\"text\":\"回答：$NONCE\"}]}}}}"

# 4) wait（轮询到 idle）
curl -s -X POST "$BASE/api/session/wait" \
  -H "cookie: $COOKIE" -H 'content-type: application/json' \
  -d "{\"type\":\"client-request\",\"rpcId\":\"$(uuidgen)\",\"method\":\"session/wait\",\"payload\":{\"args\":{\"request\":{\"sessionId\":\"$SESSION_ID\",\"timeoutMs\":30000}}}}"

# 5) 答案应包含 NONCE，且 provider/model 记录真实（非裸奔）
```

## 4. 常见故障定位

| 现象 | 根因 | 处理 |
|---|---|---|
| `gateway/arguments-invalid` | `payload.args` 不是 `{ request: {...} }` | 参数统一包进 `request` |
| `401` on `/connect` | token 错误 | 从 `rockToolInventory.connectionConfig('dsh')` 或用户处取正确 token |
| `401` on `/api/...` | 没带 cookie / cookie 过期 | 重新 `/connect` 换 cookie |
| `reason=input-required` | 模型要交互输入 | 确认 `interactions=none`；按需改用 `answer` |
| 答案为空 | 提取路径错（`data.content` → `data.message.content`） | 用 §2.4 路径 |

## 5. 诊断回报格式

先结论后依据：

```
{"ok": true/false, "summary": "<一句话结论>", "diagnostic": "<失败原因或下一步，成功时省略>"}
```

- 通过：说明「Host 地址 + 全链路 nonce 精确回传 + 认证强制生效（错误 token/无 cookie 均 401）」。
- 失败：说明卡在哪一步（connect/create/prompt/wait）、根因、以及是「代码缺陷」还是「凭据缺失/服务未起」；凭据缺失时用 ask-user 请求用户提供，不要反复重试同一命令。
