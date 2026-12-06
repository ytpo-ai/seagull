# Requirement: REQ-0136_LLM_LOG_PAGE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0136 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Seagull / LLM Proxy / 可观测） |
| 所属 Plan | [SEAGULL_LLM_LOGS_PAGE_PLAN](../plan/SEAGULL_LLM_LOGS_PAGE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-review |
| 创建日期 | 2026-11-25 |
| 最后更新 | 2026-11-25 |
| 分支 | Seagull 仓库 |

## 2. 需求描述

### 2.1 背景

Rock 端已有「LLM 中继转发日志」（`rock-llm-relay`），但它是单机本地 JSONL。Seagull LLM Proxy 是所有 bot LLM 流量的全局汇聚点，当前只把成功请求写进 `agent_messages`（`metadata.source='llm-proxy'` + `provenance`），缺 `durationMs`/`status`/`error`/模型映射/双 `sessionId`，且失败请求不落库，系统管理里也没有全局「LLM 日志」查询页。

### 2.2 目标

1. LLM Proxy 对每次请求（直连/中转、流式/非流式、成功/失败）落一条 `llm_log`，覆盖模型映射、溯源、耗时、状态、tokens、cost。
2. 提供人类员工可用的查询端点 `GET /api/llm-logs`（筛选 + 分页）。
3. 在「数据状态」分组新增「LLM 日志」页面，全局检索 bot 转发日志。

### 2.3 验收条件

- [ ] 新增 `LlmLog` schema（collection `llm_logs`），字段含 `timestamp` / `startedAt?` / `durationMs?` / `agentBotId` / `botName?` / `agentId?` / `employeeId?` / `connectorClientId?` / `relayed` / `wireProtocol?` / `pathSuffix?` / `rockSessionId?` / `toolSessionId?` / `requestModel?` / `mappedModel?` / `boundModel?` / `status?` / `success` / `error?` / `tokens?` / `cost?` / `routingReason?` / `memoryDegraded?`。
- [ ] 四个端点（`chat/completions`、`responses`、`bots/:agentBotId/chat/completions`、`bots/:agentBotId/responses`）的直连/中转、流式/非流式、成功/失败路径均落一条 `llm_log`；`durationMs` 与上游 `status`/`error` 正确记录。
- [ ] `relayed`、`agentBotId`、`employeeId`、`connectorClientId` 由 `ConnectorProvenance`/URL 解析；`requestModel`/`mappedModel`/`boundModel` 语义正确（占位 `seagull-relay` → bot 绑定模型）。
- [ ] `GET /api/llm-logs` 仅人类员工可访问，支持时间范围、`agentBotId`/bot 关键字、`employeeId`、`connectorClientId`、`relayed`、`wireProtocol`、状态、模型、sessionId 筛选 + 分页。
- [ ] 前端「LLM 日志」页（`/llm-logs`，导航「数据状态」分组）展示筛选 + 表格（时间 / Bot / 模型映射 / 协议 / 来源 / 会话ID / 状态 / 耗时 / tokens / cost / 错误）+ 分页。
- [ ] 网关 `/api/llm-logs` 路由到 agents 服务。
- [ ] `llm_log` 落库失败仅 `warn`，不阻断 LLM 转发主链路。

## 3. 技术方案摘要

- **埋点**：`LlmProxyService` 成功路径（usage 回收后）+ `LlmProxyController` 失败路径（catch）落日志；流式（SSE）完成/中断也记录；新增 `LlmLogService`（记录 + 查询）。
- **持久化**：新增 `llm-log.schema.ts`（collection `llm_logs`，`timestamps` + 索引 `timestamp`/`agentBotId`/`employeeId`/`connectorClientId`/`relayed`/`status`）。
- **查询**：`LlmLogController` `@Controller('llm-logs')`，复用 `userContext`（网关注入 `x-user-context`）人类鉴权，参照 `agent-action-log.controller.ts` 模式。
- **映射语义**：`requestModel` = 原始 `model`；`mappedModel` = 占位 `seagull-relay`（或直连实际模型）；`boundModel` = bot 绑定真实模型。

### 影响范围

- **后端（agents）**：`modules/connectors/llm-proxy/`（`llm-proxy.service.ts` / `llm-proxy.controller.ts`）+ 新增 `schemas/llm-log.schema.ts` + `modules/llm-logs/`。
- **网关**：`gateway-proxy.service.ts`（`resolveTarget` 增加 `/api/llm-logs` → agents）。
- **数据库**：新增 `llm_logs` 集合。
- **前端**：`services/llmLogService.ts` + `pages/LlmLogs.tsx` + `App.tsx` + `components/Layout.tsx`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0136_DEVELOPMENT.md) | 开发完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 集合命名：逻辑名 `llm_log`（用户定名），Mongo collection 用复数 snake `llm_logs`（与 `agent_messages` 等一致）。
- 覆盖范围：全部 LLM Proxy 请求（直连 + 中转），用 `relayed` 字段区分并支持筛选。
- `rockSessionId`/`toolSessionId` 机会式提取，取不到留空。
- 本次只做 Seagull 云端侧；Rock 侧本地转发日志由 REQ-0112/0123 承接，二者互补。
