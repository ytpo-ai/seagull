---
name: rock-runner-detection-dsh
description: 专属助理调试 dsh 执行器：安装检测、`dsh web` 常驻 Host 运行监测、token→cookie→session 服务通道调试，以及按官方文档引导安装启动。
category: runner
tags:
  - rock
  - assistant
  - connector
  - dsh
  - detection
  - runner
metadata:
  author: opencode
  version: "0.1.0"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: medium
---

# dsh 执行器：检测 / 监测 / 调试 / 安装启动

dsh（DeepSeek Harness CLI）作为 Rock 的执行后端时，走的是 **`dsh web` 常驻 Host 的 Typert HTTP Remote API**（token→cookie→session），**不是**一次性 CLI 子进程。本 skill 覆盖四项能力：安装检测、运行监测、调试、安装启动指导。

## 1. 安装检测

依次执行（命令不存在视为未安装）：

```sh
which dsh
dsh --version
```

- 都成功且输出版本 → 已安装。
- `command not found`（ENOENT）→ 未安装，转 §4 引导安装。
- 若 `dsh` 不在 PATH，但仓库内有可运行入口：`pnpm dsh --version`（仓库 `apps/cli`，bin → `lib/bin.js`）。能跑通说明 CLI 本体正常，只是入口没进 PATH。

## 2. 运行监测（`dsh web` Host）

dsh 的「运行中」= 有一个 `dsh web` HOST 在监听，且能完成认证：

```sh
# 1) 端口是否在听（默认 3080；以实际 baseUrl 为准）
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3080/
# 401 = Host 存活且要求认证；连接失败 = 没起来

# 2) 进程
pgrep -f 'dsh web'
lsof -i :3080
```

- `GET /` 返回 `401` 是**正常**的（要求认证），说明 Host 存活。
- 连接拒绝 / 无进程 → 未运行，转 §4 引导启动。

## 3. 调试（服务通道冒烟）

### 3.1 确定连接信息（易错）

- **`ROCK_DSH_REMOTE_URL` / `ROCK_DSH_REMOTE_TOKEN` 这两个环境变量代码并不读取**，只是文档提示文本。
- 真实取值：优先 `rockToolInventory.connectionConfig('dsh')` 里用户持久化的 `{ url, token }`；回退 `subagent-dsh-remote` 插件配置 `baseUrl`（默认 `http://127.0.0.1:3080`）/ `token`。
- **本会话的 `DSH_WEB_URL`（如 3087）≠ 要被委派的常驻 Host（如 3080）**，别用它推导连接地址。
- `dsh` 没有发现文件；token 只能来自配置或用户提供。

### 3.2 协议（源码验证，别猜）

参考实现：`packages/subagent/subagent-dsh-remote/src/client.ts`；网关：`packages/api/gateway/src/index.ts`。

1. 换 cookie：`GET /connect?token=<launchToken>&interactions=none` → `302` + `Set-Cookie: dsh-auth-*`。
2. API：`POST /api/<namespace>/<method>`，body：
   ```json
   { "type": "client-request", "rpcId": "<uuid>", "method": "<ns>/<method>", "payload": { "args": { "request": { ... } } } }
   ```
   **铁律：所有 session 参数都包在 `args.request` 里**，否则 `gateway/arguments-invalid`。
3. 端点：
   - `session/create` → `request: { cwd?, agentPreset?, workspaceId?, sessionId? }`，回 `{ sessionId }`。
   - `session/prompt` → `request: { requestId, sessionId, mode:'queue'|'steer', content:[{type:'text',text}] }`，回 `{ accepted:true }`。
   - `session/wait` → `request: { sessionId, timeoutMs? }`，回 `{ reason:'idle'|'input-required'|'timeout', output:{records,truncated} }`。
   - `session/cancel` → `request: { sessionId }`。
4. 提取答案：在 `output.records` 找最新 `assistant/message`，从 **`data.message.content`** 取 text 块（不是 `data.content`）。

### 3.3 端到端冒烟（nonce 验证）

用唯一 nonce（如 `PONG-<uuid>`）作 prompt，验证答案精确回传，排除缓存/幻觉：

```sh
BASE=http://127.0.0.1:3080; TOKEN=<launch token>
COOKIE=$(curl -s -D - -o /dev/null "$BASE/connect?token=$TOKEN&interactions=none" \
  | grep -i '^set-cookie:' | sed 's/^[Ss]et-[Cc]ookie: //' | cut -d';' -f1)
# create / prompt(mode:queue, content:[{type:'text',text:'回答：PONG-xxx'}]) / wait(轮询到 idle)
# 最后确认答案含 NONCE；错误 token 或 无 cookie 应返回 401
```

### 3.4 常见故障

| 现象 | 根因 | 处理 |
|---|---|---|
| `gateway/arguments-invalid` | `payload.args` 没包 `request` | 改成 `{ request: {...} }` |
| `/connect` 401 | token 错 | 取正确 token（配置或用户提供） |
| `/api/*` 401 | 无 cookie / 过期 | 重新 `/connect` |
| 答案为空 | 提取路径错 | 用 `data.message.content` |

## 4. 安装 / 启动指导（引导 agent 读官方文档）

安装/启动**以官方文档当前说明为准**，先读文档再执行：

- 官方文档：<https://deepseek-harness.github.io/deepseek-harness/>
- 仓库：<https://github.com/deepseek-ai/deepseek-harness>

典型「源码运行」流程（以文档为准，版本可能变化）：

```sh
git clone https://github.com/deepseek-ai/deepseek-harness.git
cd deepseek-harness
pnpm install
pnpm run build
pnpm dsh web          # 默认 http://127.0.0.1:3080
```

启动后 `dsh web` 会打印一行 `dsh web: http://127.0.0.1:3080/?token=<launchToken>`；**token 每进程随机、只在终端打印**，要把它配置到「执行器 → 配置」的 dsh token（或 `ROCK_DSH_REMOTE_TOKEN` 不读取，真实路径是 `rockToolInventory.connectionConfig('dsh')`）。

安装失败不要反复重试同一命令：记录原因 + 给官方文档链接，让用户手动处理。

## 5. 回报格式

```
{"ok": true/false, "summary": "<一句话结论>", "diagnostic": "<失败原因或下一步，成功时省略>"}
```

通过时说明「Host 地址 + nonce 精确回传 + 认证强制（错误 token/无 cookie 均 401）」；失败时说明卡在 connect/create/prompt/wait 哪一步、根因、以及是代码缺陷还是凭据缺失。
