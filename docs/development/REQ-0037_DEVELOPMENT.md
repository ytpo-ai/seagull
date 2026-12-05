# 开发记录：REQ-0037_TASK_CARD_EXECUTE

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0037_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

把 Rock「任务管理」面板从只读平铺表格升级为卡片视图，并给任务卡加「执行」按钮（选/换 bot、无 bot 禁用），打通「执行=分配」这一步。后端新增 run 端点 + pollTasks 历史支持；修复 rock-tasks/rock-bot-manager/gateway-reporter 的 identity 解析（信封解析 + 从 onboarding 解析真实 employeeId）。

## 2. 代码改动点

### Seagull（`app/backend/apps/agents/src/modules/`）

| 文件 | 改动 |
|---|---|
| `work-queue/work-queue.service.ts` | 新增 `run(id, owner)`（分配 bot + `in-progress`，可换 bot）；`listForEmployee(owners, employeeId)`（owner∈可见 bot ∪ 未分配且负责人为员工）；`findById` 加 `isValidObjectId` 守卫（修 UUID 任务 id 的 CastError） |
| `connectors/seat-claim/seat-claim.service.ts` | 新增 `listEmployeeBotIds(employeeId)`（认领 bot ∪ 专属助理 ∪ AI 代理，去重） |
| `connectors/gateway/connector-gateway.service.ts` | `pollTasks` 改为按员工可见 bot 集合路由并返回含终态历史；新增 `runTask`（越权 bot 抛 403）+ `toTaskDto` |
| `connectors/gateway/connector-gateway.controller.ts` | 新增 `POST /v1/connectors/gateway/tasks/:id/run` |

### Rock（`workspace/rock/packages/rock/`）

| 文件 | 改动 |
|---|---|
| `rock-tasks/src/tasks.ts` | `tasksFrom` 改为解 `{ code, message, data }` 信封（读 `data.tasks`）；新增 `taskFrom` |
| `rock-tasks/src/index.ts` | `fetchTasks` 从 `rockOnboarding.getRecord()` 解析真实 employeeId（回退静态配置）+ 日志；新增 `listBots`/`runTask` Remote |
| `rock-tasks/src/client/*` | `TasksSection` 重写为卡片（按状态分组 + `Menu` 状态筛选 + `Switch` 历史任务 + `Modal` 执行弹框选/换 bot、无 bot 禁用）；`locales` 补全；`css` 卡片/弹框样式 |
| `rock-tasks/package.json` / `tsconfig.json` | 增依赖 `dsh-agent`/`dsh-agent-preset-registry`/`dsh-session`/`dsh-llm`/`dsh-brand` + references |
| `rock-bot-manager/src/index.ts` | `fetchTasks` 解信封 + 从 onboarding 解析 employeeId + 日志 |
| `gateway-reporter/src/index.ts` | 从 `rockOnboarding.getRecord()` 解析真实 employeeId/connectorClientId（修静态 `employee-a` 导致的认领校验 403） |

## 3. 验证

- **Seagull**：`tsc --noEmit` 通过、`nest build agents` 通过、jest 通过（work-queue / seat-claim / connector-gateway）。
- **Rock**：`tsc` host+client 通过、`oxlint` 0 error、`tsdown` 构建通过、`generate-typert` 重新生成 remote client。
- **运行时**：`POST /v1/connectors/gateway/tasks/:id/run` 实测任务 → `in-progress`、owner=Coder-X；`GET /v1/connectors/gateway/tasks` 实测 Rock 拉到任务（GET 200）。

## 4. 待办 / 后续

- 「执行=B（启动 thin-relay 会话委派外部工具 + 事件回流）」为 REQ-015，见 [REQ-0038_DEVELOPMENT](./REQ-0038_DEVELOPMENT.md)。
- 调试交接详见 [CONNECTOR 任务分发链路调试](../fix/2026-11-16-connector-task-distribution-debugging.md)。
