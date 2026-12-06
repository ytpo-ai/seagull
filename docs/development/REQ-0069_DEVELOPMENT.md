# 开发记录：REQ-0069（Rock 端补齐）

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0069_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

补齐 Rock 员工工作台的任务面板：概览页补 loading/error/retry 三态并本地化 bot 名与任务状态；任务面板补「提交验收/继续」动作（两端闭环）；工作记录从仅 tool 两类扩展到 step/turn 事件（结构化渲染）；修复工作记录 loading 文案错用（加载中显示成「加载失败」）。

## 2. 代码改动点

### Seagull 后端

| 文件 | 改动 |
|---|---|
| `modules/connectors/gateway/connector-gateway.service.ts` | 新增 `submitTask`/`continueTask`（复用 workQueue.submit/continue，越权 bot 抛 403） |
| `modules/connectors/gateway/connector-gateway.controller.ts` | 新增 `POST gateway/tasks/:id/submit`、`/:id/continue` |

### Rock（`workspace/rock/packages/rock/rock-tasks/`）

| 文件 | 改动 |
|---|---|
| `src/index.ts` | 新增 `submitTask`/`continueTask` Remote；`assignTask` 重构为通用 `postTaskAction(action: run/submit/continue)` |
| `src/client/locales.ts` | 补 overview.loading、tasks.submit/continue、records.loading、records.step/turn 标签、toast.submit/continue |
| `src/client/status.ts` | 新增共享 `STATUS_ORDER` + `statusLabel`（Overview/Tasks 共用） |
| `src/client/OverviewSection.tsx` | 补 loading/error/retry；`listBots` 映射 bot 名；任务状态本地化 |
| `src/client/TasksSection.tsx` | 卡片补「提交验收/继续」按钮；`recordLabel`/`recordText`/`recordTone` 支持 step/turn；修 records loading 文案 |
| `src/types.ts` | `TaskWorkRecord` 扩展 step.start/step.end/turn.start/turn.end + turn/stepId/reason |
| `src/work-records.ts` | `eventRecord` 捕获 step/start、step/end、turn/start、turn/end |

## 3. 验证

- Seagull 后端：connector-gateway 10 测试通过（含 submit/continue 用例）、`tsc` 通过。
- Rock：`tsc` client 通过（`generate-typert` 重新生成 remote client）、vitest 8 测试通过。

## 4. 踩坑记录

- Rock 的 `@rock/rock-tasks/remote` 解析到 typert 生成产物 `lib/typert.remote-client.d.ts`，新增 `@Remote` 方法后需先跑 `tsx scripts/generate-typert.ts` 重新生成，否则类型检查仍报缺方法。

## 5. 关联 Fix

（暂无）
