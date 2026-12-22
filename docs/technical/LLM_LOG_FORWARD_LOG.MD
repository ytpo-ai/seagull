# LLM 转发日志（llm_log）技术设计

> 需求：[REQ-0136](../requirement/REQ-0136_LLM_LOG_PAGE.md) · Plan：[SEAGULL_LLM_LOGS_PAGE_PLAN](../plan/SEAGULL_LLM_LOGS_PAGE_PLAN.md)
> 与 Rock `rock-llm-relay` 转发日志（REQ-0112）互补：Rock 记本地单机 JSONL，本文档记 Seagull 云端全局日志。

## 1. 目标

在 LLM Proxy（`/v1/chat/completions`、`/v1/responses`、`/v1/bots/:agentBotId/chat/completions`、`/v1/bots/:agentBotId/responses`）对**每一次请求**落一条 `llm_log`，覆盖直连/中转、流式/非流式、成功/失败，并提供人类员工可查询的全局日志端点 + 页面。

## 2. 数据模型 `llm_logs`

| 字段 | 类型 | 来源 | 说明 |
|------|------|------|------|
| `id` | string | uuidv4 | 主键 |
| `timestamp` | Date | 落库时间 | 排序键 |
| `startedAt` | Date | 入站 | 请求到达时间 |
| `durationMs` | number | 计算 | 转发耗时 |
| `agentId` | string | 流水线 | Seagull agent id（直连=key 解析；中转=bot id） |
| `agentBotId` | string | URL/provenance | bot id（中转）；直连回退 agentId |
| `botName` | string | agent.name | bot 名称 |
| `employeeId` | string | provenance | 认领员工（中转） |
| `connectorClientId` | string | provenance | Rock 实例（中转） |
| `relayed` | boolean | provenance | 是否经 Rock 中转 |
| `wireProtocol` | string | 端点 | `chat-completions` / `openai-responses` / `anthropic-messages` |
| `pathSuffix` | string | 端点 | `/chat/completions` / `/responses` |
| `rockSessionId` | string | `x-dsh-session-id`/body `sessionId` | DSH 会话 |
| `toolSessionId` | string | `x-session-id`/`x-conversation-id` | 外部工具会话 |
| `requestModel` | string | body `model` | 原始请求模型 |
| `mappedModel` | string | 流水线 | 中转=`seagull-relay` 占位；直连=实际模型 |
| `boundModel` | string | 流水线 `modelKey` | bot 绑定真实模型 |
| `status` | number | 上游/错误 | HTTP 状态 |
| `success` | boolean | 派生 | 是否成功 |
| `error` | string | 异常 | 失败诊断 |
| `tokens` | object | 上游 usage | input/output/reasoning/cacheRead/cacheWrite/total |
| `cost` | number | 计价 | 成本 |
| `routingReason` | string | 流水线 | 路由原因 |
| `memoryDegraded` | boolean | 流水线 | 记忆降级 |

索引：`timestamp`、`agentBotId+timestamp`、`employeeId+timestamp`、`connectorClientId+timestamp`、`relayed+timestamp`、`status+timestamp`。

## 3. 埋点方案

### 3.1 成功路径（service 侧，单点 `recordUsage`）

`LlmProxyService.recordUsage` 是 4 个尾段方法（`completeWith` / `completeResponsesWith` / `streamWith` / `streamResponsesWith`）共同的 usage 回收点，已持有 `ctx`（identity + modelKey + routingReason + provenance）、`usage`、`cost`、`sessionId`。

新增可选参数 `llmMeta`（`startedAt` / `durationMs` / `pathSuffix` / `wireProtocol` / `requestModel`），在 `recordUsage` 末尾 `await llmLogService.record({...})` 落一条 `success=true, status=200` 的日志。`llmMeta` 由各尾段按端点硬编码 `pathSuffix`/`wireProtocol` 并传入 `start`。

### 3.2 失败路径（controller 侧，各端点 catch）

`LlmProxyController` 的 4 个端点 + 3 个流式 handler 的 catch 统一调用 `recordFailure(...)`：从 `provenance`（含 `rockSessionId`/`toolSessionId`）、URL `agentBotId`、body `model`、`resolveErrorStatus`/`errMsg` 组装 `success=false` 的日志。预流水线失败（鉴权/渠道/模型路由）与上游失败（502）都在此处覆盖。

### 3.3 溯源 session id 提取

`extractProvenance` 增读 `x-rock-session-id` → `rockSessionId`、`x-session-id`/`x-conversation-id` → `toolSessionId`，写入 `ConnectorProvenance`（新增两可选字段）。service 侧 `rockSessionId` 回退 body `sessionId`。

## 4. 查询端点 `GET /api/llm-logs`

- 鉴权：复用 agents 服务 `userContext`（网关注入 `x-user-context`），无上下文抛 `ForbiddenException`。
- 筛选：`from`/`to`（timestamp 区间）、`agentBotId`、`botKeyword`（`botName`/`agentBotId` regex）、`employeeId`、`connectorClientId`、`relayed`（bool）、`wireProtocol`、`model`（`requestModel`/`mappedModel`/`boundModel` regex）、`sessionId`（`rockSessionId`/`toolSessionId`）、`status`（状态码）、`success`（bool）+ 分页。
- 返回：`{ total, page, pageSize, totalPages, logs, fetchedAt }`（`logs` 按 `timestamp` 倒序）。

## 5. 落库不阻断

`LlmLogService.record` 内部 `try/catch`，失败仅 `logger.warn`，永不向调用方抛错；成功路径在 `recordUsage` 中 `await`（best-effort），失败路径 fire-and-forget。保证 LLM 转发主链路零回归。

## 6. 影响范围

- `schemas/llm-log.schema.ts`（新增）
- `modules/llm-logs/`（新增：service/controller/module）
- `modules/connectors/llm-proxy/llm-proxy.service.ts`（埋点 + 注入）
- `modules/connectors/llm-proxy/llm-proxy.controller.ts`（失败埋点 + 注入 + `extractProvenance`）
- `modules/connectors/llm-proxy/llm-proxy.types.ts`（`ConnectorProvenance` + session id）
- `modules/connectors/connectors.module.ts` + `app.module.ts`（接线）
- `apps/gateway/src/gateway-proxy.service.ts`（`/api/llm-logs` 路由）
- 前端 `services/llmLogService.ts` + `pages/LlmLogs.tsx` + `App.tsx` + `components/Layout.tsx`

## 7. Rock relay 侧会话 id 补全（REQ-0227）

执行器（Codex / DSH）经 `rock-llm-relay` 调 LLM 时不携带自己的 session id，且不能修改执行器源码。relay 侧按请求内容派生并注入 `x-rock-session-id`：

- **会话指纹**：`sha256(首条 user message + 请求 model)`。
- **首条工具调用二级匹配**：`sha256(首条工具调用序列化 {id,name,input})`；有工具调用后按「指纹, 工具调用 hash」匹配，不再依赖消息数（工具调用 id 随机，同输入两会话几乎不会相同）。提取覆盖三种协议：Anthropic `content[].tool_use`、OpenAI responses `input[].function_call`（`call_id`，`arguments` 解析为 input）、chat-completions `assistant.tool_calls[]`。
- **首轮水位**：尚无工具调用时按「请求消息数 + 响应新增 1 条 assistant」判新会话（会话结束后同输入再发 → 首请求数低于水位 → 新会话）。
- **id 格式**：`rock-relay-{UUID}`。
- **链路**：relay 注入 → gateway 对 `/v1/*` LLM Proxy 路径透传 → `llm_logs.rockSessionId` / `sessionId` 归并。

详见 [REQ-0227](../requirement/REQ-0227_RELAY_SESSION_FINGERPRINT.md) 与 `rock/packages/rock/rock-llm-relay/README.md`。
