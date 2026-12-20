---
name: rock-runner-detection-opencode
description: 专属助理调试 opencode 执行器：安装检测、opencode v2 本地 server 运行监测、REST + Basic 鉴权的服务通道调试，以及按官方文档引导安装启动。
category: runner
tags:
  - rock
  - assistant
  - connector
  - opencode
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

# opencode 执行器：检测 / 监测 / 调试 / 安装启动

opencode v2 是「桌面应用 + 本地常驻 server」（client/server 架构）。Rock 的接法是**连常驻 server 走 HTTP REST + Basic 鉴权**，**不是** spawn 一次性子进程。本 skill 覆盖四项能力：安装检测、运行监测、调试、安装启动指导。

## 1. 安装检测

```sh
which opencode
opencode --version
```

- 都成功且输出版本 → 已安装。
- `command not found`（ENOENT）→ 未安装，转 §4 引导安装。

## 2. 运行监测（本地 server）

opencode 的「运行中」= 桌面应用/本地 server 在监听，并写下了发现文件：

```sh
# 1) 发现文件（server 自报 url + password）
cat ~/.local/state/opencode/service.json
# 形如 {"url":"http://127.0.0.1:49374","password":"..."}

# 2) 端口探测（用发现文件里的 url）
curl -s -o /dev/null -w '%{http_code}\n' <url>/
```

- 发现文件存在且 `url` 可连通 → 运行中。
- 文件缺失 / 端口拒绝 → 未运行，转 §4 引导启动。
- 注意：`~/.local/state/opencode/service.json` **只属于 opencode**，与 dsh 无关。

## 3. 调试（服务通道冒烟）

### 3.1 确定连接信息（易错）

- 优先 `rockToolInventory.connectionConfig('opencode')` 里用户持久化的 `{ url, token }`（**token 即 Basic 鉴权的 password**）。
- 回退：读发现文件 `~/.local/state/opencode/service.json` 的 `{ url, password }`。
- 运行时配置与发现文件二者取其一；都缺则说明 opencode 服务未起或未配置。

### 3.2 协议（源码验证，别猜）

参考实现：`packages/subagent/subagent-opencode/src/client.ts`；契约：`docs/technical/ROCK_OPENCODE_ACCESS.MD`。

- **鉴权**：`Authorization: Basic base64("opencode:" + password)`（用户名固定 `opencode`）。
- **端点**：

| 操作 | 端点 | 关键请求 | 关键响应 |
|---|---|---|---|
| 建会话 | `POST /api/session` | `{ title?, agent?, location:{directory} }` | `{ data:{ id } }` |
| 派发 | `POST /api/session/{id}/prompt` | `{ text }` | `{ data:{ id, sessionID, type:'user' } }` |
| 收结果 | `GET /api/session/{id}/message` | — | `{ data:[ message... ] }` |
| 取消 | `POST /api/session/{id}/interrupt` | — | `{ interrupted: boolean }` |

- **消息生命周期**：`user` → `assistant`（`content:[{type:'text'|'reasoning'|'tool', text}]`，`finish: stop|length|tool-calls|content-filter|error`）→ `idle`（`{ outcome: succeeded|failed|interrupted, error? }`）。
- **权威完成信号 = `idle` 消息**；答案 = 最新非空 `assistant` 消息的 text 部分（按时间排序取最新，跳过空消息）。
- stopReason：`idle.outcome=succeeded` → completed；`failed` / `interrupted` → error（可按 `idle.error.type` 归为 limit/auth/product）。

### 3.3 端到端冒烟（nonce 验证）

用唯一 nonce（如 `PONG-<uuid>`）作 prompt，验证答案精确回传：

```sh
BASE=<service url>; PASS=<password>
AUTH="Authorization: Basic $(printf 'opencode:%s' "$PASS" | base64)"
# 1) 建会话 → sessionId
# 2) prompt content 含 PONG-<uuid>
# 3) 轮询 message 直到出现 idle 消息
# 4) 断言最新 assistant 文本含 NONCE；错误 password 应 401
```

### 3.4 常见故障

| 现象 | 根因 | 处理 |
|---|---|---|
| 401 | password 错 / 未带 Basic 头 | 重新从发现文件/配置取 password |
| 连接拒绝 | 本地 server 未起 | 转 §4 引导启动 |
| 轮询拿不到 `idle` | 会话还没跑完 / 超时 | 继续轮询；确认 `assistant` 有 `finish` |
| 答案为空 | 取了空 `assistant` 消息 | 跳过空消息，取最新非空 |

## 4. 安装 / 启动指导（引导 agent 读官方文档）

安装/启动**以官方文档当前说明为准**，先读文档再执行：

- 官方文档：<https://opencode.ai/docs>
- 仓库：<https://github.com/anomalyco/opencode>

opencode v2 是桌面应用 + 本地常驻 server：启动桌面应用即拉起本地 server 并写入 `~/.local/state/opencode/service.json`。若只有 CLI，按官方文档启动其本地 server。

安装失败不要反复重试同一命令：记录原因 + 给官方文档链接，让用户手动处理。

## 5. 回报格式

```
{"ok": true/false, "summary": "<一句话结论>", "diagnostic": "<失败原因或下一步，成功时省略>"}
```

通过时说明「server 地址 + nonce 精确回传 + 鉴权强制（错误 password 401）」；失败时说明卡在哪一步、根因、以及是代码缺陷还是凭据缺失/服务未起。
