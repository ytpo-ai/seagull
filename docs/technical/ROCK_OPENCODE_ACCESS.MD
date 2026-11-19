# Rock 接入 opencode v2：REST + Basic 鉴权（非子进程）

> 范围：`workspace/rock` 的 `@deepseek-ai/dsh-subagent-opencode`（`packages/subagent/subagent-opencode/`），REQ-0089。
> 端点与字段来自 opencode v2 常驻 server 的 `/openapi.json`（本机 2.2.5，138 端点）。

## 0. 结论

opencode v2 本身是「桌面应用 + 本地常驻 server」（client/server 架构），所以 Rock 的「非子进程」接入 = **连常驻 server 走 REST**，不 spawn 子进程：

- **发现**：读注册文件 `~/.local/state/opencode/service.json`（`{ url, password }`，`servicePath` 可配，`url`/`password` 可覆盖）。
- **鉴权**：`Authorization: Basic base64("opencode:"+password)`（用户名固定 `opencode`）。
- **派发/回执/取消**：`POST /api/session` → `POST /api/session/{id}/prompt` → 轮询 `GET /api/session/{id}/message` → `POST /api/session/{id}/interrupt`。

## 1. 端点契约

| 操作 | 端点 | 关键请求 | 关键响应 |
|---|---|---|---|
| 建会话 | `POST /api/session` | `{ title?, agent?, location:{directory} }` | `{ data:{ id } }` |
| 派发 | `POST /api/session/{id}/prompt` | `{ text }` | `{ data:{ id, sessionID, type:'user' } }` |
| 收结果 | `GET /api/session/{id}/message` | — | `{ data:[ message... ] }` |
| 取消 | `POST /api/session/{id}/interrupt` | — | `{ interrupted: boolean }` |

## 2. 消息生命周期（回执依据）

一次 run 的消息序列：`user`（prompt 返回）→ `assistant`（`{ content:[{type:'text'|'reasoning'|'tool', text}], finish: stop|length|tool-calls|content-filter|error }`）→ `idle`（`{ outcome: succeeded|failed|interrupted, error? }`）。

- **权威完成信号 = `idle` 消息**；`assistant` 只带 `finish`/`content`。
- 输出 = 最新非空 `assistant` 消息的 text 部分（按 `time.created` 排序取最新，跳过空消息）。
- stopReason 映射：`idle.outcome=succeeded` → completed（`finish=length` → max-tokens、`finish=content-filter` → refusal）；`idle.outcome=failed` → error（按 `idle.error.type` 归类 `limit`/`auth`/`product`）；`idle.outcome=interrupted` → error。

## 3. 配置（`Config`）

| 字段 | 默认 | 含义 |
|---|---|---|
| `providerName` | `opencode` | `ctx.subagents` 注册名 |
| `servicePath` | `~/.local/state/opencode/service.json` | 发现文件 |
| `url` / `password` | — | 显式覆盖（成对） |
| `agent` | — | 固定 opencode agent id |
| `pollIntervalMs` | `500` | 消息轮询间隔 |

## 4. 生命周期

- `start()`：`assertUsableCwd` → `resolveService`（读 service.json / 显式 url+password，缺失 fail loud）→ `OpencodeClient` → `startOpencodeRun`。
- 回执：`createSession` + `prompt` 后轮询 `listMessages`，观察到 `idle` 即收尾。
- `dispose()`：`interrupt`（best-effort）+ 本地 settle aborted；**不杀 opencode server**（会话驻留其存储，UI 可见可续）。

## 5. 三不变量映射

| 不变量 | opencode 侧落点 |
|---|---|
| 执行目录 | `POST /api/session.location.directory`（= 父工作区） |
| 上下文注入 | `session.agent`（可选）+ 项目 `AGENTS.md`/instructions（opencode 配置承载） |
| LLM proxy | 部署级：opencode provider `baseURL` → Seagull gateway（首版未在 provider 内 wiring） |

## 6. 风险

- 首版仅本机（复用根密码）；跨机需 `POST /api/pair` → `GET /auth/connect/{code}` 换 30 天 session token（不共享根密码）。
- `permissions`/`model` 语义「需实测」，首版未入 Config（记入 README Known Limitations）。
- 回执为轮询（未接 `/api/event` SSE）；版本升级需回归（spec 可运行时拉取校验）。
