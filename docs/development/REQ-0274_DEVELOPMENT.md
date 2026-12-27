# Development: REQ-0274_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0274_DEVELOPMENT |
| 关联 Requirement | [REQ-0274](../requirement/REQ-0274_ROCK_DISPATCH_VERIFY_PROJECT_LEAD.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-32f64c89-fabb-4986-86ac-1720320edfc9 |
| 开发日期 | 2026-12-27 |
| 状态 | 已完成 |

## 2. 实现摘要

Rock 编排对 `bot-completed` 任务不再拉起专属助理验收会话，改为动态解析任务所属项目的「研发项目负责人」bot，以该 bot 身份拉起验收会话（`executionBotId = 项目负责人`），prompt 携带最小任务上下文 + `skill_get rock-task-verify`。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-tasks/src/orchestration.ts` | `buildVerifyPrompt(task)` 带任务上下文；新增 `resolveVerifyBot` / `PROJECT_LEAD_ROLE` / `VerifyBotCandidate`；移除 `VERIFY_SESSION_PREFIX` |
| `rock/packages/rock/rock-tasks/src/index.ts` | `verifySessionId` → `verifySessions` per-task 单飞；新增 `autoLaunchVerifySession` / `resolveVerifyBotId`；`launchAssistantSession` 仅保留 dispatch；`launchSession` 增加可选 `prompt`（verify 时跳过 `openTask`） |
| `rock/packages/rock/rock-tasks/tests/orchestration.spec.ts` | 同步 verify 测试：项目负责人 bot + `executionBotId` 断言 + `resolveVerifyBot` 用例 |

### 前端

无。

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 单元测试通过（orchestration.spec.ts，13 用例）
- [x] TypeCheck 通过（`tsc -p packages/rock/rock-tasks/tsconfig.json --noEmit`）
- 验证说明：`pnpm exec vitest run packages/rock/rock-tasks/tests/orchestration.spec.ts` 全绿。

## 5. 踩坑记录

- `exactOptionalPropertyTypes` 下，`{ role: string | undefined }` 不能赋给 `{ role?: string }`；映射候选时改用条件展开只保留已定义字段。

## 6. 关联 Fix

无。
