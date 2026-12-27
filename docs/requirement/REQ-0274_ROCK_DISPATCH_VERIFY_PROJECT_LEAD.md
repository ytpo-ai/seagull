# Requirement: REQ-0274_ROCK_DISPATCH_VERIFY_PROJECT_LEAD

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0274 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-32f64c89-fabb-4986-86ac-1720320edfc9 |
| 状态 | in-review |
| 创建日期 | 2026-12-27 |
| 最后更新 | 2026-12-27 |

## 2. 需求描述

### 2.1 背景

Rock 编排原对 `bot-completed` 任务拉起专属助理验收会话（`assistant-verify-`），由助理读 events 轨迹核验。改为动态解析任务所属项目的「研发项目负责人」bot，以该 bot 身份拉起验收会话。

### 2.2 目标

- 验收会话改由「研发项目负责人」bot 动态承接（复用派发 bot 选择机制，角色侧重 manager）。
- 验收 prompt 携带最小任务上下文 + `skill_get rock-task-verify`，不读 events 轨迹。
- 单飞 per-task 绑定，任务离开 `bot-completed` 时释放。

### 2.3 验收条件

- [ ] `pollOrchestration` 对 `bot-completed` 任务走 `autoLaunchVerifySession`，不再走 `launchAssistantSession('verify')`。
- [ ] `resolveVerifyBot` 优先任务项目专属「研发项目负责人」，其次全局；排除未绑定/跨项目 bot。
- [ ] 验收会话不写任务归档（`openTask` 跳过），prompt 含 taskId/title/description、不含 `includeEvents`。
- [ ] 单测（orchestration.spec）通过、`tsc` 通过。

## 3. 技术方案摘要

- `rock/packages/rock/rock-tasks/src/orchestration.ts`：`buildVerifyPrompt(task)`、`resolveVerifyBot`、`PROJECT_LEAD_ROLE`。
- `rock/packages/rock/rock-tasks/src/index.ts`：`verifySessions` per-task 单飞、`autoLaunchVerifySession`、`resolveVerifyBotId`、`launchSession` 增加可选 `prompt` 参数（verify 时跳过 `openTask`）。

### 影响范围

- **后端**：Rock 编排（rock-tasks）
- **前端**：无
- **数据库**：无
- **API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0274_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 与 REQ-0273（Seagull 侧 skill/规则）配套；本需求只管 Rock 侧。
