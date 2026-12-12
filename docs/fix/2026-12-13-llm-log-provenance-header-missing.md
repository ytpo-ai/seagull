# 修复：llm_logs 缺 session-id/relayed 溯源 + cloud-llm-adapter relay 默认值

## 1. 基本信息

- 标题：gateway 丢 Rock LLM 溯源头导致 llm_logs 缺 session-id/relayed；cloud-llm-adapter relay 默认 false 易漏配
- 日期：2026-12-13
- 负责人：lead
- 关联 Requirement：[REQ-0136 LLM 日志页](../requirement/REQ-0136_LLM_LOG_PAGE.md)、[REQ-0147 LLM session id 透传](../requirement/REQ-0147_LLM_SESSION_ID_PASSTHROUGH.md)、[REQ-0148 父会话注入](../requirement/REQ-0148_PARENT_SESSION_INJECT.md)
- 所属 Feature：[CONNECTOR](../feature/CONNECTOR.md)
- 所属项目：Seagull + Rock
- 内部编号：2026-12-13-llm-log-provenance-header-missing
- Agent Name：lead
- Agent Session：
- 是否落盘（用户确认）：是

## 2. 问题现象

- 用户侧表现：`llm_logs`（Seagull 云端全局 LLM 日志）中 `rockSessionId` / `toolSessionId` 字段为空，无法按 DSH 会话 / 外部工具会话归并定位 LLM 调用。
- 附带问题：`x-seagull-relayed` 同样丢失 → `relayed` 恒为 `false`，中转请求的 `mappedModel` 记成真实模型而非 `seagull-relay` 占位。
- 触发条件：Rock 的 `cloud-llm-adapter` / `rock-llm-relay` 发起的 LLM 调用经 gateway(3100) 转发到 agents 服务时。
- 影响范围：LLM 日志页的会话归并、中转/直连溯源、session trace 收口。
- 严重程度：中

## 3. 根因分析

- 直接原因：gateway `forward()` 只白名单转发 `content-type` / `authorization` / `x-request-id` / 签名上下文，丢弃了 `x-rock-session-id`、`x-session-id`、`x-conversation-id` 与整套 `x-seagull-*` 溯源头。agents 侧 `LlmProxyController.extractProvenance` 因此拿不到任何 session/provenance 头。
- 深层原因：Rock 侧（REQ-0147/0148）已正确注入并转发这些头，云端（REQ-0136）也已正确读取写入，唯独中间 gateway 这一跳没有透传，链路在 gateway 断开。
- 相关模块/文件：
  - `app/backend/apps/gateway/src/gateway-proxy.service.ts`（丢头）
  - `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.controller.ts`（`extractProvenance`，读取端）
  - `rock/packages/rock/rock-llm-relay/src/relay.ts`（注入/转发端）
  - `rock/packages/rock/cloud-llm-adapter/src/{index,adapter}.ts`（relay 默认值 + 注入 `x-rock-session-id`）

## 4. 修复动作

- 修复方案：
  1. gateway `forward()` 对 LLM Proxy 路径受控透传 7 个溯源/session 头（白名单式，不做全量透传）。
  2. `cloud-llm-adapter` 的 `providerSchema.relay` 默认值 `false → true`：漏配 relay 时默认走 connector-key + `/v1/bots/{agentId}` 云端 Proxy 留 llm_logs；官方 API provider 显式 `relay: false` 直连。
- 代码改动点：
  - `app/backend/apps/gateway/src/gateway-proxy.service.ts`：新增 `LLM_PROVENANCE_HEADERS` 常量 + `isLlmProxyPath()`，`forward()` 中按路径透传。
  - `rock/packages/rock/cloud-llm-adapter/src/index.ts`：`relay: z.boolean().default(true)` + docstring 示例 + `ProviderConfig.relay` JSDoc。
  - `rock/packages/rock/cloud-llm-adapter/README.md`：配置表补 `relay` 行，示例标注默认值与官方 API 直连写法。
- 兼容性处理：透传仅限 LLM Proxy 路径（`/v1/chat/completions`、`/v1/responses`、`/v1/bots/:id/{chat/completions,responses,messages}`），不触及 `/v1/connectors/*` 等其他 `/v1` 路由；官方 API provider 行为不变（仍显式 `relay:false`）。

## 5. 验证结果

- 验证步骤：
  - Rock：`pnpm exec vitest run packages/rock/cloud-llm-adapter`（含新增 schema 默认值用例）。
  - Seagull：`npx jest gateway-proxy.service.spec`（新增「LLM Proxy 路径透传」「非 LLM 路径不透传」两条用例）。
- 验证结论：通过
- 测试与检查：
  - Rock `cloud-llm-adapter` 31 tests 全绿。
  - Seagull gateway 本改动用例通过；`routes issue-redirect-token to life-script backend` 1 条为预先存在失败（`resolveTarget` 无该路由规则，与本次无关）。

## 6. 风险与后续

- 已知风险：`routes issue-redirect-token` 既有失败用例未纳入本次修复（独立问题，需另议）。
- 后续优化：可考虑把 gateway 的溯源/session 头透传收敛为统一白名单机制，避免与未来新增头脱节。
- 是否需要补充功能文档/API文档：否

## 7. 补充修复（2026-12-13）：执行器侧注入 session 头

第 3 节定位的「gateway 丢头」只是链路中间环节；live relay 日志（`workspace/.rock/llm-relay-logs.jsonl`）显示 `toolType: dsh` 的入站请求**根本没有 session 头**，根因在执行器侧：

- **DSH 执行器**（跑在 `/Users/van/Workspace/forks/deepseek-harness`，web profile）：`llm-pi-ai` 对 `/v1/bots/{agentBotId}` relay 路由，按 run 的 `request.sessionId` 注入 `x-rock-session-id` / `x-session-id`（`prepareHeaders` 钩子）。
- **Codex**：部署 skill `rock-config-codex.md` 的 provider 增加 `env_http_headers = { "x-rock-session-id" = "DSH_PARENT_SESSION_ID", "x-session-id" = "DSH_PARENT_SESSION_ID" }`（`subagent-codex` 已按 run 注入该 env；stdio 生效，socket 常驻 daemon 需注意 env 固定）。

修复后链路：执行器发 session 头 → relay 转发 → gateway 透传 → `llm_logs` 记录 `rockSessionId` / `toolSessionId`。生效条件：DSH 执行器（3080）重启加载新源码；codex 重跑部署 skill 写新 `config.toml`。
