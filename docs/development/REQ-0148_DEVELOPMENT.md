# Development: REQ-0148_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0148_DEVELOPMENT |
| 关联 Requirement | [REQ-0148](../requirement/REQ-0148_PARENT_SESSION_INJECT.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_LLM_SESSION_ID_PASSTHROUGH_PLAN](../plan/ROCK_LLM_SESSION_ID_PASSTHROUGH_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-c8399b9a-30e2-4786-b71a-27d8cc58b469 |
| 开发日期 | 2026-11-26 |
| 状态 | 已完成 |

## 2. 实现摘要

把父（委派方）DSH 会话 id 下发给子执行器，使场景1（Rock 任务外派）的外部执行器 LLM 调用能归并到父任务会话：

1. `subagent-dsh-sdk` / `subagent-codex` 在 spawn 子进程时，把 `request.parent.session.id` 经 env `DSH_PARENT_SESSION_ID` 注入。
2. 子执行器（nested DSH）的 `cloud-llm-adapter` 在 relay 路由下优先读 `DSH_PARENT_SESSION_ID` 作为 `x-rock-session-id`（覆盖子自身 session id）。

## 3. 代码改动点

### Rock（workspace/rock）

| 文件 | 改动说明 |
|------|----------|
| `packages/subagent/subagent-dsh-sdk/src/index.ts` | 新增 `PARENT_SESSION_ID_ENV`；`start()` 把 `request.parent.session.id` 并入 `env` |
| `packages/subagent/subagent-codex/src/index.ts` | 新增 `PARENT_SESSION_ID_ENV`；`start()` 把 `request.parent.session.id` 并入 socket/stdio 两种 spec 的 `env` |
| `packages/rock/cloud-llm-adapter/src/adapter.ts` | `run()` relay 路由下 `x-rock-session-id` 优先取 `process.env.DSH_PARENT_SESSION_ID`，回退 `options.sessionId` |

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 单元测试通过：`subagent-codex` 57 tests、`subagent-dsh-sdk` + `daemon` 通过（已更新 `subagent-codex.spec.ts` 的 spawn env 断言包含 `DSH_PARENT_SESSION_ID`）。
- [x] TypeCheck：修改包无类型错误。
- 验证说明：codex 单测断言 spawn env 含 `DSH_PARENT_SESSION_ID`（值任意 string）。

## 5. 踩坑记录

- `subagent-codex.spec.ts` 原本对 spawn env 做了**精确对象断言** `{ OPENAI_API_KEY: 'fake' }`，注入后需改为 `expect.objectContaining` + `DSH_PARENT_SESSION_ID: expect.any(String)`。
- 注入点选在 subagent provider（有 `request.parent.session.id` 且负责 spawn），而非 `rock-tasks`：后者只创建 thin-relay agent，真正的子进程 spawn 发生在委派工具触发 provider 时。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
