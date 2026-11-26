# Plan: SEAGULL_LLM_LOGS_PAGE_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Seagull / LLM Proxy / 可观测） |
| 需求管理 ID | —（拆分为 REQ-0136） |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | in-review |
| 优先级 | high |
| 创建日期 | 2026-11-25 |

## 2. 背景

Rock 端已有「LLM 中继转发日志」（`rock-llm-relay`，REQ-0112/0123），但它只记录**单机本地 JSONL**，不是全局视角。Seagull 的 LLM Proxy（`/v1/chat/completions`、`/v1/responses`、`/v1/bots/:agentBotId/...`）才是所有 bot LLM 流量的**全局汇聚点**。

当前 Proxy 只把成功请求写进 `agent_messages`（`metadata.source='llm-proxy'` + `provenance`），存在三个可观测缺口：

1. **缺转发观测字段**：没有 `durationMs`、上游 `status`、`error`、`pathSuffix`、`requestModel`（原始 model）、`mappedModel`/`boundModel` 映射、双 `sessionId`（rock/tool）。
2. **失败不落库**：失败路径直接抛 Nest `HttpException`，不产生任何日志记录。
3. **无全局查询入口**：系统管理里没有「LLM 日志」页，无法跨 bot 检索转发记录。

## 3. 目标

1. 在 LLM Proxy 侧对**每一次请求**（直连/中转、流式/非流式、成功/失败）落一条 `llm_log` 记录，字段对齐 Rock `RelayForwardLog` + Seagull 业务字段（模型映射、溯源、耗时、状态、tokens、cost）。
2. 提供人类员工可用的查询端点 `GET /api/llm-logs`（筛选 + 分页）。
3. 在「数据状态」分组新增「LLM 日志」页面（与「日志查询」并列），全局检索 bot 转发日志。

## 4. 执行步骤

1. [ ] **技术设计**：`docs/technical/` 落一份 LLM 转发日志数据模型 + 埋点方案（含流式/失败路径时序与字段来源）。
2. [ ] **数据模型**：新增 `apps/agents/src/schemas/llm-log.schema.ts`（`LlmLog`，collection `llm_logs`，字段见 §3）。
3. [ ] **埋点**：`LlmProxyService` 成功路径（usage 回收后）+ `LlmProxyController` 失败路径（catch 记 `status`/`error`/`durationMs`）落日志，流式（SSE）完成/中断也记；新增 `LlmLogService`（记录 + 查询）。
4. [ ] **查询端点**：`GET /api/llm-logs`（人类 `userContext` 鉴权 + 筛选 + 分页），并在 `gateway-proxy.service.ts` 注册 `/api/llm-logs` → agents 路由。
5. [ ] **前端**：`services/llmLogService.ts` + `pages/LlmLogs.tsx`（筛选 + 表格 + 分页）+ `App.tsx` 路由 `/llm-logs` + `Layout.tsx`「数据状态」导航项。
6. [ ] **验证与文档**：埋点/查询单测、前端 lint/build；更新 `docs/feature/CONNECTOR.md` 追溯表 + development 记录。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0136 | LLM 日志页（`llm_log` 全局 bot 转发日志落库 + 查询端点 + 系统管理查询页） | [REQ-0136_LLM_LOG_PAGE](../requirement/REQ-0136_LLM_LOG_PAGE.md) | in-review |

## 6. 关键影响点

- **后端（agents 服务）**：`modules/connectors/llm-proxy/`（`llm-proxy.service.ts` / `llm-proxy.controller.ts`）埋点；新增 `schemas/llm-log.schema.ts` + `modules/llm-logs/`（controller/service/module）。
- **网关**：`gateway-proxy.service.ts` 的 `resolveTarget` 增加 `/api/llm-logs` → agents。
- **数据库**：新增 `llm_logs` 集合 + 索引（`timestamp`、`agentBotId`、`employeeId`、`connectorClientId`、`relayed`、`status`）。
- **前端**：`services/llmLogService.ts`、`pages/LlmLogs.tsx`、`App.tsx`、`components/Layout.tsx`。
- **测试/文档**：单测（埋点 + 查询）、前端 lint/build、feature 追溯表 + development。

## 7. 风险与依赖

- **埋点覆盖盲区**：流式（SSE）中断、失败抛异常、多协议（chat/responses/anthropic）四端点必须全覆盖，否则日志有缺口；验收条件要求成功/失败都落库。
- **日志不阻断转发**：`llm_log` 落库失败仅 `warn`，LLM 转发主链路零回归（对齐 Rock `log-store` 的「best-effort」策略）。
- **鉴权依赖**：复用 agents 服务现有 `userContext`（网关注入 `x-user-context`）人类鉴权，与 `agent-action-logs` 同款，无新增依赖。
- **字段来源**：`rockSessionId`（`x-dsh-session-id` header 或 body `sessionId`）与 `toolSessionId` 机会式提取，取不到留空（与 Rock 侧语义一致）。
- **`boundModel` 解析**：relayed 时由 `seagull-relay` 占位模型路由到 bot 绑定模型，需在 `resolvePipeline` 内解析后写入；非 relayed 时 `mappedModel` 即实际路由模型。

## 8. 备注

- 集合命名：逻辑名 `llm_log`（用户定名），Mongo collection 用复数 snake `llm_logs`（与 `agent_messages`/`agent_sessions`/`connector_events` 一致）。
- 映射语义（与 Rock `RelayForwardLog` 对齐）：`requestModel` = 原始请求 `model`；`mappedModel` = relay 打上的占位符 `seagull-relay`（或直连时的实际模型）；`boundModel` = bot 绑定真实模型（claim 解析）。
- 覆盖范围：全部 LLM Proxy 请求（直连 + 中转），用 `relayed` 字段区分，页面提供筛选。
- 本次只做 Seagull 云端侧；Rock 侧 `rock-llm-relay` 本地转发日志已由 REQ-0112/0123 承接，二者互补（本地单机 vs 云端全局）。
