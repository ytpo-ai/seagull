# Plan: 移除 seagull 云端 opencode 主动触发遗留代码

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0315 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-1b5fa324-eda7-4578-8a24-887bd30f9e97 |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-12-31 |

## 2. 背景

seagull 云端 runtime 曾内建「主动拉起 opencode session」的执行通道（旧 opencode 专线）：当 `agent.config.execution.provider=opencode` 且任务类型命中白名单时，runtime 会 HTTP 直连同机 opencode，走 `createSession → promptSession → subscribeEvents` 完成执行。

该专线已在产品决策层判退役：

- `docs/product/ENUMS_AND_STATES.md`：`run engine | native / opencode` → 遗弃 `opencode`、收敛为 `native`（2026-11-15 确认）。
- `docs/technical/EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` §5 形态 C「旧 opencode 专线」→ 退役。

但代码层仍是完整接线的 live 代码（`modules/opencode/`、两个 opencode executor engine、opencode 路由/门禁/预算策略、agent-task worker 的 opencode 活动超时等）。对应 `docs/TODO.md` 的 TODO-003（opencode LLM 路由分支清理）与 TODO-009（移除 `config.execution` 解析），二者长期「待处理」。

> ⚠️ 与 rock 本地接入 opencode（`subagent-opencode`，REQ-0089）**无关**：rock 是本地工作台把 opencode v2 常驻 server 当作 agent 工具委派（REST + Basic），不在本次清理范围。

## 3. 目标

1. 删除 seagull 云端 runtime「主动触发 opencode」的全部代码，执行链路收敛为单一 `native` 通道。
2. **保留** 与 opencode 无关的 Agent 每日 Cost 预算闸门（REQ-001），从 `agent-opencode-policy.service.ts` 中拆分出来。
3. 删除前端 opencode 专用任务页、opencode 相关环境变量与根目录 `opencode.json`。
4. 更新相关文档，标记 TODO-003 / TODO-009 完成。

## 4. 执行步骤

1. [ ] 后端：删除 `modules/opencode/` 整目录 + 两个 opencode executor engine + `opencode-serve-router.service.ts`。
2. [ ] 后端：拆分 `agent-opencode-policy.service.ts`（保留预算闸门，删除 opencode 门禁），收敛 `agent-executor.service.ts` 路由为 native，清理 `agent-executor.helpers.ts` / `agent.types.ts` / `agent.module.ts` / `agent-executor-runtime.service.ts` / `agent.service.ts`。
3. [ ] 后端：清理 `agent-task.worker.ts` 的 opencode 活动超时与 serve 路由，删除 schema 字段（`agent-run.schema.ts` 的 `executionChannel`/`executionData`，`agent-task.schema.ts` 的 `serveId`）。
4. [ ] 配置：删除 `.env.example` 中 opencode 相关变量并升级 `ENV_VERSION`；删除根目录 `opencode.json`。
5. [ ] 前端：删除 `pages/AgentTaskRunner.tsx`（含路由入口）与 `agentService.ts` 的 `executionChannel` 类型。
6. [ ] 文档：更新 `docs/feature/AGENT_RUNTIME.md` / `AGENT_BOT.md` / `docs/api/AGENTS_API.md` / `docs/api/LEGACY_API.md`，标记 `docs/TODO.md` TODO-003/009 完成，维护 dailylog。
7. [ ] 验收：后端 `npm run lint` + `npm run typecheck` + 相关 Jest 测试，前端 `npm run lint` + `npm run build`，全通过后 merge。

## 5. 文件级实施指导

> development 在独立 session 执行，不带 plan 上下文。以下逐文件改动点 + 验收点，按此执行即可。

### 5.1 删除（整文件）

| 文件 | 说明 |
|------|------|
| `app/backend/apps/agents/src/modules/opencode/opencode.module.ts` | 删除 |
| `app/backend/apps/agents/src/modules/opencode/opencode.adapter.ts` | 删除（`createSession`/`promptSession`/`subscribeEvents`/`abortSession`/`getSessionStatus` 全部 HTTP 直连实现） |
| `app/backend/apps/agents/src/modules/opencode/opencode-execution.service.ts` | 删除（830 行执行桥接） |
| `app/backend/apps/agents/src/modules/opencode/contracts/opencode.contract.ts` | 删除 |
| `app/backend/apps/agents/src/modules/opencode/opencode.adapter.spec.ts` | 删除 |
| `app/backend/apps/agents/src/modules/opencode/opencode-execution.service.spec.ts` | 删除 |
| `app/backend/apps/agents/src/modules/agents/executor-engines/opencode-agent-executor.engine.ts` | 删除 |
| `app/backend/apps/agents/src/modules/agents/executor-engines/opencode-streaming-agent-executor.engine.ts` | 删除 |
| `app/backend/apps/agents/src/modules/agent-tasks/opencode-serve-router.service.ts` | 删除 |
| `opencode.json`（仓库根目录） | 删除（本地 opencode 配置，已确认废弃） |
| `app/frontend/src/pages/AgentTaskRunner.tsx` | 删除（opencode 专用 SSE Runner 页），同时移除路由/菜单入口引用 |

### 5.2 修改

| 文件 | 改动要点 | 验收点 |
|------|----------|--------|
| `modules/agents/agent-opencode-policy.service.ts` | **拆分而非整删**。删除 opencode 门禁：`assertOpenCodeExecutionGate`、`parseOpenCodeExecutionConfig`、`parseTaskRoutingConfig`、`parseModelBinding`、`matchesModelBinding`、`isModelBindingCheckEnabled`、`OpenCodeExecutionConfig`/`OpenCodeModelBinding` 接口、`OPENCODE_ALLOWED_ROLE_CODES`、`OPENCODE_BUDGET_*` 之外的 opencode 常量。**保留**预算闸门：`applyAgentBudgetGate` 及其私有依赖（`parseAgentBudgetConfig`/`evaluateAgentBudgetUsage`/`evaluateAgentDailyCostUsage`/`publishAgentDailyCostExceededEvent`/`resolveAlertReceiverId`/`isSystemActorId`/`toRecord`/`resolveBudgetPeriodStart`）。文件重命名为 `agent-budget-policy.service.ts`，类名 `AgentBudgetPolicyService` | 预算闸门逻辑（REQ-001）行为不变；opencode 门禁不再被任何代码引用 |
| `modules/agents/agent-executor.service.ts` | 删除 `DEFAULT_OPENCODE_TASK_TYPES`、`openCodeExecutionService` 注入、`cancelOpenCodeSession` 方法。`resolveExecutionRoute` 收敛为恒返回 `native`（可保留签名减小改动面，内部不再路由 opencode；`finalizeExecutionRoute` 的 opencode gate 删除）。`prepareExecution` 返回体去掉 `openCodeExecutionConfig` 或置 null。`buildExecutionData` 去掉 opencode 相关字段（`enabled/strictExecution/selected/endpoint/endpointRef/authEnable/taskRouting/modelPolicy`） | `npm run typecheck` 通过；执行路由只走 native；无 `OpenCodeExecutionConfig` 引用残留 |
| `modules/agents/executor-engines/agent-executor-engine.router.ts` | 移除 `OpencodeAgentExecutorEngine`/`OpencodeStreamingAgentExecutorEngine` 的 import 与注册，engines 数组只保留两个 native engine | 路由 `resolve('detailed'|'streaming', 'native')` 正常 |
| `modules/agents/executor-engines/agent-executor-engine.types.ts` | `AgentExecutionChannel` 从 `'native'|'opencode'` 收敛为 `'native'`（或删 channel 维度）；删除 `OpenCodeExecutionConfig` re-export、`ResolvedOpenCodeRuntime`、`AgentExecutorEngineInput.openCodeExecutionConfig`、`logResolvedOpenCodeRuntime` | typecheck 通过 |
| `modules/agents/executor-engines/native-agent-executor.engine.ts` / `native-streaming-agent-executor.engine.ts` | 检查是否引用 opencode 类型/字段，去掉 `openCodeExecutionConfig`/`logResolvedOpenCodeRuntime` 相关 | typecheck 通过 |
| `modules/agents/agent-executor.helpers.ts` | 删除 `OpenCodeRuntimeSource` 类型与 `resolveOpenCodeRuntimeOptions` 函数（其余 helpers 保留） | typecheck 通过 |
| `modules/agents/agent.types.ts` | 删除 `ProjectBinding.opencodeProjectPath`、`AgentContext.opencodeRuntime`、`runtimeRouting.preferredChannel` 中的 opencode 取值、`runtimeLifecycle.onOpenCodeSession` | typecheck 通过 |
| `modules/agents/agent.module.ts` | 移除 `OpenCodeModule` import、`OpencodeAgentExecutorEngine`/`OpencodeStreamingAgentExecutorEngine` provider；`AgentOpenCodePolicyService` 改名为 `AgentBudgetPolicyService`（import 同步） | DI 装配正常 |
| `modules/agents/agent-executor-runtime.service.ts` | `RuntimeExecutionOptions.executionChannel` 收敛为 `'native'`（或删）；`metadata.executionChannel`/`executionData` 按 5.3 的 schema 决策处理 | typecheck 通过 |
| `modules/agents/agent.service.ts` | 删除 `cancelOpenCodeSession` 方法（约 652 行附近） | typecheck 通过 |
| `modules/agent-tasks/agent-task.worker.ts` | 删除 `OpenCodeAdapter`/`OpenCodeServeRouterService` 注入、`isOpenCodeChannel` 分支、`withActivityAwareTimeout` 方法、`openCodeSessionId`/`openCodeRuntimeEndpoint`/`openCodeRuntimeAuthEnable` 变量、`onOpenCodeSession` 生命周期回调、`cancelOpenCodeSession` 调用、`serve`/`serveId` 相关（`pickServe`/`markServeAcquire`/`markServeRelease`）。保留 `withStepTimeout` + `withAbsoluteDeadline`（通用超时），opencode 分支统一走 `withStepTimeout` | typecheck 通过；worker 超时逻辑只走 step/absolute timeout |
| `modules/agent-tasks/agent-task.module.ts` | 移除 `OpenCodeModule` import、`OpenCodeServeRouterService` provider | DI 装配正常 |
| `modules/agent-tasks/agent-task.service.ts` | 检查 `serveId`/opencode 引用（若 `createAgentTask` 或 task 状态里透传 serveId 则一并清理） | typecheck 通过 |
| `modules/agent-tasks/runtime-sse-stream.service.ts` | 检查 opencode 事件/字段引用，一并清理 | typecheck 通过 |
| `schemas/agent-run.schema.ts` | 删除 `executionChannel` 字段（第 20-21 行）与 `executionData` 字段（第 23-24 行），不写迁移脚本（历史数据允许残留，schema 不再声明） | typecheck 通过；无 `executionChannel`/`executionData` 引用残留 |
| `schemas/agent-task.schema.ts` | 删除 `serveId` 字段（第 34-35 行） | typecheck 通过 |
| `app/backend/.env.example` | 删除 `OPENCODE_SERVER_URL`（112 行）、`OPENCODE_MODEL_BINDING_CHECK_ENABLED`（127 行）；同步删除 `OPENCODE_SERVER_AUTH_ENABLE`、`OPENCODE_SERVE_REGISTRY`、`AGENT_TASK_OPENCODE_*`（`AGENT_TASK_OPENCODE_INACTIVITY_TIMEOUT_MS`/`ABSOLUTE_TIMEOUT_MS`/`ACTIVITY_POLL_INTERVAL_MS`，若存在于 env 文件）。**同步升级 `# ENV_VERSION=`**（见 `docs/rules/ENV.md`） | env 无 opencode 残留；ENV_VERSION 已升级 |
| `app/frontend/src/services/agentService.ts` | 删除 `executionChannel?: 'native'|'opencode'` 两处类型（201/231 行附近），及 `createAgentTask` 入参里若含 opencode 字段 | 前端 build 通过 |

### 5.3 文档

| 文件 | 改动 |
|------|------|
| `docs/feature/AGENT_RUNTIME.md` | 「OpenCode 执行门禁与扩展字段」等 opencode 章节删除或标注「已移除（PLAN-0315）」；相关代码文件表移除 opencode 行；「相关文档」opencode 系列 plan 标注退役 |
| `docs/feature/AGENT_BOT.md` | 更新 TODO-007~009 引用（opencode 下线已落地） |
| `docs/api/AGENTS_API.md` | 移除 `execute-with-opencode`、`opencode-status` 等 opencode 端点说明 |
| `docs/api/LEGACY_API.md` | `/ei/opencode/*` 端点标注「已退役（EI 服务已移除 + opencode 专线退役）」 |
| `docs/TODO.md` | TODO-003 / TODO-009 状态 → 已完成，完成时间 2026-12-31 |
| `docs/plan/_INDEX.md` / `docs/requirement/_INDEX.md` | 登记 PLAN-0315 / REQ-0282 / REQ-0283 |
| `docs/dailylog/` | 新增当日记录 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0282 | 后端 opencode 主动触发链路清理（opencode 模块/引擎/路由/policy 拆分/worker/schema/env/opencode.json） | [链接](../requirement/REQ-0282_OPENCODE_ACTIVE_TRIGGER_BACKEND_REMOVAL.md) | draft |
| REQ-0283 | 前端清理 + 文档更新（AgentTaskRunner 删除 + agentService 类型 + docs 体系） | [链接](../requirement/REQ-0283_OPENCODE_FRONTEND_DOCS_CLEANUP.md) | draft |

## 7. 关键影响点

- **后端**：删除 `modules/opencode/` 模块、2 个 executor engine、serve 路由服务；拆分 policy 服务；收敛执行路由。
- **前端**：删除 `AgentTaskRunner.tsx` 页面及其路由入口。
- **数据库**：`agent_runs` 删除 `executionChannel`/`executionData` 字段声明（历史数据不迁移）；`agent_tasks` 删除 `serveId` 字段声明。
- **API**：`agent.service.ts` 删除 `cancelOpenCodeSession`；`docs/api/AGENTS_API.md` 移除 opencode 端点说明。
- **文档**：feature / api / TODO / dailylog 更新。

## 8. 风险与依赖

1. **预算闸门误删风险**（最高）：`agent-opencode-policy.service.ts` 同时承载 opencode 门禁与 REQ-001 预算闸门，必须拆分保留后者，整删会导致 Agent 每日 Cost 额度管控失效。验收需回归 REQ-001 行为。
2. **schema 字段删除**：`agent_runs`/`agent_tasks` 字段删除不写迁移脚本（用户决策），Mongoose 对历史文档里多出的字段天然忽略，无运行时风险；但需确认无代码再读这些字段。
3. **worker 超时行为**：删除 opencode 活动感知超时后，异步任务超时只走 step/absolute timeout，需确认通用超时覆盖原场景。
4. **DI 装配**：`agent.module.ts` / `agent-task.module.ts` 移除 import 后，若遗漏 provider 会导致启动失败，需 `npm run build:agents` 冒烟。
5. **rock 侧不受影响**：`rock/packages/subagent/subagent-opencode/` 与相关 seed skill（`rock-deploy-bot-opencode.md` 等）不在本次范围。

## 9. 备注

- 本 plan 属「旧功能优化/清理」，不新增产品文档；不改动 `docs/product/ENUMS_AND_STATES.md`（该处已表达「遗弃 opencode」结论，本次是落地）。
- 编号：PLAN-0315 / REQ-0282 / REQ-0283（已通过 `builtin.work.number.reserve` 分配）。
