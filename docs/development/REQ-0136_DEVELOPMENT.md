# Development: REQ-0136_LLM_LOG_PAGE

> 日期：2026-11-25
> Requirement：[REQ-0136](../requirement/REQ-0136_LLM_LOG_PAGE.md)
> Plan：[SEAGULL_LLM_LOGS_PAGE_PLAN](../plan/SEAGULL_LLM_LOGS_PAGE_PLAN.md)
> 技术设计：[LLM_LOG_FORWARD_LOG](../technical/LLM_LOG_FORWARD_LOG.MD)
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0136_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 实现摘要

在 Seagull LLM Proxy 侧新增全局 LLM 转发日志（`llm_log`）：每次 LLM 请求（直连/中转、流式/非流式、成功/失败）落一条可查询日志，并在「数据状态」分组新增「LLM 日志」页面，全局检索 bot 转发记录（模型映射 / 溯源 / 耗时 / 状态 / tokens / cost）。

## 2. 关键代码改动

| 交付物 | 位置 |
|---|---|
| `LlmLog` schema（collection `llm_logs`） | `apps/agents/src/schemas/llm-log.schema.ts` |
| `LlmLogService`（`record` + `query`） | `apps/agents/src/modules/llm-logs/llm-log.service.ts` |
| `LlmLogController`（`GET /api/llm-logs`） | `apps/agents/src/modules/llm-logs/llm-log.controller.ts` |
| `LlmLogModule` | `apps/agents/src/modules/llm-logs/llm-log.module.ts` |
| 成功埋点（`recordUsage` + 4 尾段传 `llmMeta`） | `apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` |
| 失败埋点（4 端点 catch + 3 流式 handler catch）+ `extractProvenance` 会话 id | `apps/agents/src/modules/connectors/llm-proxy/llm-proxy.controller.ts` |
| `ConnectorProvenance` 增 `rockSessionId`/`toolSessionId` | `apps/agents/src/modules/connectors/llm-proxy/llm-proxy.types.ts` |
| 模块接线 | `connectors.module.ts` + `app.module.ts` |
| 网关路由 `/api/llm-logs` → agents | `apps/gateway/src/gateway-proxy.service.ts` |
| 前端服务 | `app/frontend/src/services/llmLogService.ts` |
| 前端页面 | `app/frontend/src/pages/LlmLogs.tsx` |
| 路由 + 导航 | `app/frontend/src/App.tsx` + `components/Layout.tsx` |

## 3. 验证

- 后端 `tsc --noEmit -p tsconfig.json` 通过；`eslint`（改动文件）通过。
- `npx jest apps/agents/src/modules/llm-logs apps/agents/src/modules/connectors/llm-proxy`：`llm-log.service.spec.ts`（3 用例）+ `llm-proxy.service.spec.ts`（已含 `llmLogService` mock）通过，合计 20 用例通过。
- 前端 `npm run build`（`tsc` + `vite build`）通过。
- 注：`llm-proxy-anthropic.spec.ts` 为未跟踪 WIP，引用尚未落地的 `anthropicToChatRequest`/`chatResultToAnthropic`，非本次改动引入，未修复。

## 4. 提交

（待提交，commit message 见 session 记录）

## 5. 阻塞项 / 待办

- `toolSessionId`/`rockSessionId` 机会式提取：成功路径经 `extractProvenance`（`x-dsh-session-id` → rockSessionId、`x-session-id`/`x-conversation-id` → toolSessionId）透传，body `sessionId` 作为 `rockSessionId` 兜底；取不到留空。
- 预流水线失败（无 Bearer key / 无效 connector key 的 401 早退）未落日志，仅记录进入 try 块后的失败（鉴权/ownership/渠道/模型路由/上游）。
