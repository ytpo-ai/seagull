# Plan: ROCK_TASK_CARD_EXECUTE_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-16 |

## 2. 背景

Rock 控制台「任务管理」面板目前是**只读平铺表格**（`rock-tasks` 的 `TasksSection.tsx`），只能展示「认领 bot 的活跃任务」一列，无法按状态查看、无法看历史终态任务、也无法触发执行。员工实际工作流需要：从任务卡片直接「选/换执行 bot 并运行」，把任务分配给某个 bot，由该 bot 绑定的**外部 agent 工具**（codex/pi/dsh/opencode/claude-code）执行，执行过程产生的 session 事件经 `gateway-reporter` 回流 Seagull。

## 3. 目标

1. 任务管理页卡片化，按状态分组展示，支持状态筛选，支持查看历史（终态）任务。
2. 任务卡片提供「执行」按钮：弹框内选择执行 bot，已分配 bot 的任务可更换 bot，无 bot 时禁用运行。
3. 「执行」= 后端分配 owner=bot + `in-progress`，再启动该 bot 的 thin-relay 会话（`ctx.agents`），thin-relay 经 `tool-subagent` 委派给绑定外部工具执行；执行事件经已实现的 `gateway-reporter` 自动回流 Seagull（`POST /v1/connectors/report`）。

## 4. 执行步骤

1. [ ] 后端：`pollTasks` 支持返回历史终态（`accepted/rejected/done`）；新增 `POST /v1/connectors/gateway/tasks/:id/run`（校验 bot ∈ 员工可见集合[认领∪专属助理]，owner=bot + `in-progress`，支持换 bot）。
2. [ ] Rock host：`rock-tasks` Remote 增 `listBots()`（复用 `rock-bot-manager.listBotsUnified()`）与 `runTask(taskId, botId)`（调后端 run 端点分配 bot；thin-relay 会话委派经 spike 确认受阻，回退 A）。
3. [ ] Rock host：`gateway-reporter` 从 `rockOnboarding.getRecord()` 解析真实 `employeeId`/`connectorClientId`（修复静态 `employee-a` 导致的认领校验 403）。
4. [ ] Rock client：`TasksSection` 重写为卡片，按状态分组 + 状态筛选（`SegmentedControl`/`Pill`）+ 「历史任务」开关（终态折叠，默认收起）。
5. [ ] Rock client：执行弹框（`Modal` + `Menu` 选 bot；显示当前 bot、可换；无 bot 禁用并给原因；提交后 `runTask` + 结果/Toast）。
6. [ ] 文案 locale 补全（zh/en）+ loading/empty/error/disabled + 明暗双主题。
7. [ ] 验证：后端 jest / Rock vitest / `tsc` / `build`（host+client bundle）；两仓库提交。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-014 | 任务卡片化 + 执行流（选/换 bot、外部工具执行、事件回流） | [CONNECTOR_REQ-014_TASK_CARD_EXECUTE](../requirement/CONNECTOR_REQ-014_TASK_CARD_EXECUTE.md) | done（执行回退 A） |
| REQ-015 | 执行=B：会话拉起 + 外部工具委派 + 事件回流 | [CONNECTOR_REQ-015_SESSION_LAUNCH_EVENT_FLOW](../requirement/CONNECTOR_REQ-015_SESSION_LAUNCH_EVENT_FLOW.md) | in-progress |

## 6. 关键影响点

- **后端**：`connectors` 网关（`connector-gateway.controller/service`）、`work-queue.service`（run/assign 语义 + 历史状态查询）。
- **前端（Rock）**：`rock-tasks`（host Remote + client UI）、复用 `rock-bot-manager` 的 bot 列表与 `dsh-subagent`/`dsh-agent-loop`；`gateway-reporter` identity 解析。
- **数据库**：无新集合；`work_items` 复用（owner/status）。
- **API**：新增 `POST /v1/connectors/gateway/tasks/:id/run`；`GET /v1/connectors/gateway/tasks` 增加历史状态参数。
- **文档**：CONNECTOR feature 追溯表 + 本 requirement。

## 7. 风险与依赖

- 「启动 thin-relay 会话 → 委派外部工具」依赖 `dsh-agent-loop` + `dsh-subagent` 的运行时接线（bot ↔ agent-loop agent 条目 ↔ session），开发中需小范围验证 `ctx.agents` 拉起路径；若受阻断，回退为「仅分配 + 明确提示待 bot 接单」。
- 换 bot 需做「bot 属于该员工可见集合」越权校验。
- `gateway-reporter` identity 若不同步修复，事件会被 Seagull 认领校验 403 拒绝。
- Rock 为独立仓库，需单独提交。

## 8. 备注

- 执行结果第一版为「分配 + 触发委派」，流式输出与事件回流（`gateway-reporter`）复用既有会话事件链路，不在本需求重复实现。
