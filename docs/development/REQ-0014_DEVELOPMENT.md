# Development: REQ-0014_LLM_PROXY（LLM Proxy 8 步流水线）

> 关联 Plan：`docs/plan/SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN.md` · Requirement：`docs/requirement/REQ-0014_LLM_PROXY.md`
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0014_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 结论

落地 `POST /v1/chat/completions` 对外端点 + 8 步流水线，兑现 D-001「外部 agent 零改造接入」：

- 外部 agent 把 `base_url` 指向 Seagull gateway（`:3100`）、`api_key` 填 agent key 即可调用 LLM。
- 流水线：鉴权 → 渠道解析 → 额度校验（只告警）→ 记忆注入 → 模型路由 → 转发上游 → usage 回收。
- gateway 新增 `/v1/*` 转发，agents `InternalContextMiddleware` 放行该端点。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| 端点位置 | 实现在 `apps/agents`（复用 `ProxyService`/`MemoryRouterService`），gateway 改写 `/v1/chat/completions` → `/api/v1/chat/completions`（对外唯一入口） |
| 原始响应 | controller 用 `@Res()` 直接写响应，绕过全局 `ResponseInterceptor` 与 `ValidationPipe`（返回 OpenAI 原始格式） |
| 记忆注入内容 | `MemoryHit` 扩展 `content` 字段（D-031 仅约束 Mongo 元数据不存内容，召回结果是瞬时视图）；mem0 adapter 回填 `item.memory` |
| 额度 v1（B5） | 复用 `agent.config.llm.quota` + `agent_messages` 成本聚合 + `agent.cost.exceeded` message-center 事件，只告警不阻断 |
| 模型路由 v1 | `tier → 档位`（core_kernel/manager→high，executor→medium，intern→low）；无 scenario（LLM Proxy 端点无 session）；`allowOverride` 默认放行显式 model |
| 流式 | 复用 `ProxyService.streamChat`，onToken 组装 OpenAI-compatible chunk；结束补 `finish_reason:stop` chunk |

## 3. 实现改动

- `modules/connectors/llm-proxy/llm-proxy.types.ts`：OpenAI-compatible 请求/响应/流式 chunk 类型。
- `modules/connectors/llm-proxy/llm-proxy.service.ts`：8 步流水线 + 记忆注入渲染（身份内核前缀 + 相关经验块）+ usage 回收（写 `agent_messages` + 成本计算）。
- `modules/connectors/llm-proxy/llm-proxy.controller.ts`：`POST /v1/chat/completions`，非流式 JSON / 流式 SSE。
- `apps/gateway/src/gateway-v1.controller.ts`（新增）+ `gateway-proxy.service.ts`（`/v1/*` 转发、`/v1/chat/completions` 改写、SSE 检测、超时）。
- `security/internal-context.middleware.ts`：放行 `/api/v1/chat/completions`。
- `modules/memory/contracts/memory-provider.interface.ts` + `providers/mem0.provider.ts`：`MemoryHit.content` 回填。

## 4. 验证结果

- `llm-proxy.service.spec.ts` 4 用例通过：无效 key 抛 401、非流式 OpenAI 响应、degraded 时仅注入身份内核前缀、显式 model 覆盖路由。
- 全量 34 用例（含 M1 memory 回归）通过；`build:all` 编译通过、ESLint 通过。

## 5. 遗留 / 待确认

- **scenario 路由调整**：当前 `tier→档位` 无 scenario 微调（LLM Proxy 端点不携带 scenario）；M3 引入 session 绑定后补齐。
- **流式 usage 精确回收**：`ProxyService.streamChat` 不返回 usage，当前流式落 `agent_messages` 时 tokens 为空、成本为 0；后续从 SSE `usage` chunk 精确回收。
- **运行时冒烟未做**：编译 + 单测通过，但未对活体 MongoDB/Redis/Mem0 做 `nest start` 端到端验证（`build` 不跑 DI 装配）。
