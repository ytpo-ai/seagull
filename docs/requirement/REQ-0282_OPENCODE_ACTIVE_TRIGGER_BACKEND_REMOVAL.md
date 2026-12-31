# Requirement: REQ-0282_OPENCODE_ACTIVE_TRIGGER_BACKEND_REMOVAL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0282 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md) |
| 所属 Plan | [OPENCODE_ACTIVE_TRIGGER_REMOVAL_PLAN](../plan/OPENCODE_ACTIVE_TRIGGER_REMOVAL_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-1b5fa324-eda7-4578-8a24-887bd30f9e97 |
| 状态 | in-review |
| 创建日期 | 2026-12-31 |
| 最后更新 | 2026-12-31 |

## 2. 需求描述

### 2.1 背景

seagull 云端 runtime 内建「主动拉起 opencode session」旧专线已判退役（`docs/product/ENUMS_AND_STATES.md`、`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` §5 形态 C），但后端代码仍完整接线。对应 `docs/TODO.md` TODO-003 / TODO-009。

### 2.2 目标

删除 agents 服务中 opencode 主动触发的全部后端代码，执行链路收敛为单一 `native` 通道；**保留** Agent 每日 Cost 预算闸门（REQ-001）；删除相关 schema 字段与环境变量。

### 2.3 验收条件

- [x] `modules/opencode/` 整目录、两个 opencode executor engine、`opencode-serve-router.service.ts`、根目录 `opencode.json` 均已删除。
- [x] `agent-opencode-policy.service.ts` 已拆分为 `agent-budget-policy.service.ts`，预算闸门逻辑（`applyAgentBudgetGate` 及其依赖）完整保留、opencode 门禁删除。
- [x] 全仓 `grep -ri opencode` 在 agents 服务业务代码中无「主动触发」残留（rock 侧 `subagent-opencode` 与 seed skill 除外）。
- [x] `agent-run.schema.ts` 删除 `executionChannel`/`executionData`，`agent-task.schema.ts` 删除 `serveId`（不写迁移脚本）。
- [x] `.env.example` 无 opencode 残留，`ENV_VERSION` 已升级。
- [x] `npm run lint` + `npm run typecheck` 通过；`npm run build:agents` 冒烟通过；相关 Jest 测试（若有 opencode spec 已随删）通过。

## 3. 技术方案摘要

执行链路从「native/opencode 双通道」收敛为「native 单通道」：

1. 删除 opencode 直连模块与执行引擎。
2. `AgentExecutorEngineRouter` 只保留 native engine；`AgentExecutorService.resolveExecutionRoute` 恒返回 `native`。
3. 拆分 `agent-opencode-policy.service.ts`：opencode 门禁删除、预算闸门保留并独立成服务。
4. `agent-task.worker.ts` 删除 opencode 活动感知超时与多 serve 路由，统一走通用 step/absolute timeout。
5. 清理 schema 字段与环境变量。

### 影响范围

- **后端**：`modules/opencode/`、`modules/agents/executor-engines/`、`modules/agents/agent-opencode-policy.service.ts`（拆分）、`agent-executor.service.ts`、`agent-executor.helpers.ts`、`agent.types.ts`、`agent.module.ts`、`agent-executor-runtime.service.ts`、`agent.service.ts`、`modules/agent-tasks/*`、`schemas/agent-run.schema.ts`、`schemas/agent-task.schema.ts`、`app/backend/.env.example`、根目录 `opencode.json`。
- **前端**：无（见 REQ-0283）。
- **数据库**：`agent_runs` 删 `executionChannel`/`executionData` 声明；`agent_tasks` 删 `serveId` 声明（历史数据不迁移）。
- **API**：删除 `AgentService.cancelOpenCodeSession`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0282_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 最高风险：`agent-opencode-policy.service.ts` 拆分时勿整删，预算闸门（REQ-001）必须保留。
- 详细逐文件改动见 plan 文档 §5「文件级实施指导」。
- 不修改 rock 侧 `subagent-opencode` 与 opencode 相关 seed skill。
