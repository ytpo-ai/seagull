# Development: REQ-0282_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0282_DEVELOPMENT |
| 关联 Requirement | [REQ-0282](../requirement/REQ-0282_OPENCODE_ACTIVE_TRIGGER_BACKEND_REMOVAL.md) |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md) |
| 所属 Plan | [OPENCODE_ACTIVE_TRIGGER_REMOVAL_PLAN](../plan/OPENCODE_ACTIVE_TRIGGER_REMOVAL_PLAN.md)（PLAN-0315） |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d3433462affeBIX6p8KY6vKmqR |
| 开发日期 | 2026-12-31 |
| 状态 | 已完成 |

## 2. 实现摘要

按 REQ-0282 完成 agents 服务 opencode 主动触发链路的后端清理，执行通道收敛为单一 `native`：

1. **删除 opencode 直连模块与执行引擎**：整删 `modules/opencode/`、两个 opencode executor engine、`opencode-serve-router.service.ts`、根目录 `opencode.json`。
2. **拆分策略服务**：`agent-opencode-policy.service.ts` 重命名为 `agent-budget-policy.service.ts`，类名 `AgentBudgetPolicyService`；保留 REQ-001 预算闸门 `applyAgentBudgetGate` 及其私有依赖，删除 opencode 门禁/路由/模型绑定校验相关方法与常量。
3. **执行路由收敛 native**：`AgentExecutorEngineRouter` 仅注册 `NativeAgentExecutorEngine` / `NativeStreamingAgentExecutorEngine`；`AgentExecutorService.resolveExecutionRoute` 恒返回 `native`（`source=native_only`），删除 `finalizeExecutionRoute`、`resolvePreferredExecutionChannel`、`buildExecutionData`、`logResolvedOpenCodeRuntime`、`cancelOpenCodeSession`；**预算闸门改为在 detailed / streaming 执行前无条件调用**，保持 REQ-001 行为。
4. **Worker 收敛通用超时**：`agent-task.worker.ts` 删除 `OpenCodeAdapter` / `OpenCodeServeRouterService` 注入、`serve`/`serveId` 逻辑、活动感知超时 `withActivityAwareTimeout`、`onOpenCodeSession` 回调与 `cancelOpenCodeSession` 调用；统一走 `withStepTimeout` + `withAbsoluteDeadline`。
5. **Schema / Env 清理**：`agent-run.schema.ts` 删 `executionChannel`/`executionData`，`agent-task.schema.ts` 删 `serveId`（不写迁移脚本）；`.env.example` 删 `OPENCODE_SERVER_URL`、`OPENCODE_MODEL_BINDING_CHECK_ENABLED`，`ENV_VERSION` 升级 `3.0.0` → `4.0.0`；`collaboration-context.types.ts` 删 `opencodeProjectPath`。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/modules/opencode/**` | 整目录删除（module/adapter/execution service/contract/spec） |
| `apps/agents/src/modules/agents/executor-engines/opencode-*.engine.ts` | 两个 opencode 执行引擎删除 |
| `apps/agents/src/modules/agent-tasks/opencode-serve-router.service.ts` | Multi-Serve 路由服务删除 |
| `opencode.json`（根目录） | 删除 |
| `apps/agents/src/modules/agents/agent-budget-policy.service.ts` | 由 `agent-opencode-policy.service.ts` 拆分重命名，仅保留预算闸门（REQ-001） |
| `apps/agents/src/modules/agents/agent-budget-policy.service.spec.ts` | 由原 policy spec 重命名并适配类名 |
| `apps/agents/src/modules/agents/agent-executor.service.ts` | 移除 opencode 服务/路由/配置/日志/取消；预算闸门改为无条件执行前调用；路由恒返回 `native` |
| `apps/agents/src/modules/agents/agent-executor.helpers.ts` | 删除 `OpenCodeRuntimeSource`、`resolveOpenCodeRuntimeOptions` |
| `apps/agents/src/modules/agents/agent.types.ts` | 删除 `opencodeProjectPath`、`opencodeRuntime`、`runtimeRouting.preferredChannel`、`runtimeLifecycle.onOpenCodeSession` |
| `apps/agents/src/modules/agents/agent.module.ts` | 移除 `OpenCodeModule` 与 opencode engine provider，改注册 `AgentBudgetPolicyService` |
| `apps/agents/src/modules/agents/agent-executor-runtime.service.ts` | `RuntimeExecutionOptions` 移除 `executionChannel`/`executionData` 并停止写入 run metadata |
| `apps/agents/src/modules/agents/agent.service.ts` | 删除 `cancelOpenCodeSession` facade |
| `apps/agents/src/modules/agents/executor-engines/agent-executor-engine.types.ts` | `AgentExecutionChannel` 收敛为 `'native'`；删除 opencode 配置/运行时类型 |
| `apps/agents/src/modules/agents/executor-engines/agent-executor-engine.router.ts` | 只注册 two native engines |
| `apps/agents/src/modules/agent-tasks/agent-task.worker.ts` | 移除 opencode 注入/超时/serve/cancel 逻辑，保留 step/absolute 超时 |
| `apps/agents/src/modules/agent-tasks/agent-task.module.ts` | 移除 `OpenCodeModule`、`OpenCodeServeRouterService` |
| `apps/agents/src/modules/agent-tasks/agent-task.service.ts` | 移除 `serveId` 入参/赋值 |
| `apps/agents/src/modules/agent-tasks/agent-task.controller.ts` | 响应移除 `serveId` |
| `apps/agents/src/schemas/agent-run.schema.ts` | 删除 `executionChannel`/`executionData` 字段声明 |
| `apps/agents/src/schemas/agent-task.schema.ts` | 删除 `serveId` 字段声明 |
| `apps/agents/src/modules/runtime/runtime-persistence.service.ts` | `createRun` 移除 executionChannel/executionData 处理 |
| `apps/agents/src/modules/runtime/runtime-orchestrator.service.ts` | 移除 executionChannel/executionData 透传 |
| `apps/agents/src/modules/runtime/runtime-ei-sync.service.ts` | 移除对已删字段 `executionData.sync` 的写入 |
| `libs/contracts/src/collaboration-context.types.ts` | 删除 `ProjectBinding.opencodeProjectPath` |
| `app/backend/.env.example` | 删 opencode 环境变量，`ENV_VERSION` 升 `4.0.0` |
| `apps/agents/src/modules/agents/executor-engines/agent-executor-engine.router.spec.ts` | 适配 native-only 路由 |
| `apps/agents/src/modules/agents/agent-executor.service.spec.ts` | 删除 `resolveOpenCodeRuntimeOptions` 用例 |
| `apps/agents/src/modules/agent-tasks/agent-task-timeout.spec.ts` | 删除 opencode 活动超时与 adapter/cancel 用例 |

### 前端

无改动（REQ-0283 负责）。

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `agent_runs.executionChannel` / `agent_runs.executionData` | 删除 schema 声明（历史数据不迁移） |
| `agent_tasks.serveId` | 删除 schema 声明（历史数据不迁移） |

## 4. 验证结果

- [x] 单元测试通过（相关 spec：`agent-budget-policy.service.spec.ts`、`agent-executor-engine.router.spec.ts`、`agent-task-timeout.spec.ts`、`agent.service.spec.ts` 等 14 suites / 98 tests 通过）
- [x] Lint / TypeCheck 通过（改动文件 ESLint 0 error；`npm run build:agents` 通过）
- [ ] 功能验证通过（本任务仅做静态/单测验证，运行期由后续联调验证）
- 验证说明：
  - `npx tsc --noEmit -p tsconfig.json` 仅剩 `mcp-client.controller.ts` 4 条 TS4053（与本次改动无关，main 基线同样存在）。
  - Jest 全量聚合运行 3 个失败套件（`agent-executor.service.spec.ts` 的 tool input repair、`identity-kernel.renderer.spec.ts`、`context-assembler.service.spec.ts`）均为 main 基线已有失败，已在主仓复现确认非本次引入。
  - 全仓 `grep -ri opencode` 剩余引用均为 connector 类型 / 执行器名称 / bot 身份等非主动触发语义，按 plan 约定保留。

## 5. 踩坑记录

- `agent-opencode-policy.service.ts` 同时承载 opencode 门禁与 REQ-001 预算闸门：拆分时仅保留预算相关私有方法，并将预算闸门调用从「仅 opencode 通道」改为「所有执行前」，避免通道收敛后预算管控失效。
- `agent-run.schema.ts` 删除 `executionData` 后，`runtime-ei-sync.service.ts` 中 `$set 'executionData.sync'` 仍存在写入逻辑，一并移除，避免残留死字段引用。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

**关联文档**

- Plan：[OPENCODE_ACTIVE_TRIGGER_REMOVAL_PLAN](../plan/OPENCODE_ACTIVE_TRIGGER_REMOVAL_PLAN.md)
- Requirement：[REQ-0282_OPENCODE_ACTIVE_TRIGGER_BACKEND_REMOVAL](../requirement/REQ-0282_OPENCODE_ACTIVE_TRIGGER_BACKEND_REMOVAL.md)
