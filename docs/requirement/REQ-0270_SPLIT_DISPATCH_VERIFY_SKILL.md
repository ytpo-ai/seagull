# Requirement: REQ-0270_拆分派发与验收 skill + 精简编排提示词

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0270 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-ef6c0ef7-eb43-4620-b5c0-217e239eba35 |
| 状态 | in-review |
| 创建日期 | 2026-12-25 |
| 最后更新 | 2026-12-25 |

## 2. 需求描述

### 2.1 背景

PLAN-0306 / REQ-0260 + REQ-0261 落地后，`rock-task-orchestration` 把「派发」和「完工核验」两段指令合并在一个 skill 里，只绑定专属助理（`human-exclusive-assistant`）；Rock 编排轮询器把 `pending`（待派发）与 `bot-completed`（待核验）合成**一个专属助理会话**，并在 `buildOrchestrationPrompt()` 里把编排规则全文 + 任务清单 + 候选 bot 清单 + 可见项目清单一起塞进提示词。

问题：

1. **派发与验收耦合**：验收（核验 bot 完工）不一定由专属助理完成，但当前 skill 与编排会话把两者绑死，无法独立复用/换执行者。
2. **提示词冗余**：任务信息、bot 列表、项目列表这些数据，专属助理在执行会话里本来就会用 `task.list` / `task.show` / `bot.list` 自己查；编排规则全文也在 skill 里已有。拼进提示词属于冗余，白白消耗上下文。

### 2.2 目标

1. 把 `rock-task-orchestration` 拆成两个独立 skill：`rock-task-dispatch`（派发）、`rock-task-verify`（验收），使「验收」不再与专属助理硬耦合（暂仍绑定专属助理，后续可换核验者）。
2. Rock 侧把「派发 poll」和「核验 poll」拆成独立触发、独立会话。
3. 精简编排提示词：去掉任务/bot/项目清单与内联规则，只留一句「按对应 skill 执行」；skill 全文改为会话内按需 `skill-get` 取回（不再 `defaultActiveSkillIds` 常驻注入）。

### 2.3 验收条件

- [x] `rock-task-orchestration` 已删除，替换为 `rock-task-dispatch` + `rock-task-verify` 两个 seed skill（`app/data/seed/skills/`）。
- [x] `roles.json` 中专属助理 `skills` 引用两个新 skill；`defaultActiveSkillIds` 移除 orchestration（dispatch/verify 不再常驻注入）。
- [x] Rock 侧 pending 与 bot-completed 分别独立触发、独立单飞会话（会话前缀 `assistant-dispatch-` / `assistant-verify-`）。
- [x] 编排提示词不再包含任务/bot/项目清单与内联规则，只含最小触发指令（指明 skill slug + 按需 skill-get）。
- [x] 专属助理在编排会话中可经 `skill-get` 取回对应 skill 全文并按之执行（派发 / 验收路径均可走通）。
- [x] `rock-tasks` 单测（`orchestration.spec.ts` 等）通过，覆盖「独立触发 + 最小 prompt + 打回后重派发」等路径。

## 3. 技术方案摘要

文件级改动点与接口契约详见 [PLAN-0306 §10 Enhance](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md)。核心：

- **云端 seed**：拆 skill + 改 `roles.json` 绑定 + `manifest.json` 版本升 27。
- **Rock `rock-tasks`**：`orchestration.ts` 拆 helper + 重写最小 prompt；`index.ts` 拆 `pollOrchestration` 为派发/核验两段 + 拆 `launchOrchestration`，单飞字段一拆二；移除 `launchOrchestration` 中对 `listBots`/`listProjects` 的调用。
- **skill 激活**：从 `defaultActiveSkillIds` 移除 dispatch/verify，编排 prompt 指示助理用 `skill-get` 取全文（用户确认）。

### 影响范围

- **后端（云端）**：无业务逻辑改动，仅 seed 数据（`roles.json` / `skills` / `manifest.json`）。
- **Rock**：`rock/packages/rock/rock-tasks/src/{orchestration.ts,index.ts}` + `tests/orchestration.spec.ts`。
- **数据库**：无 schema 改动。
- **API/工具**：无新增工具；复用 `builtin.work.task.list/show/update`、`builtin.agent.bot.list`、`skill-get`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0270_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **核验者暂不变更**：本需求只拆 skill + 拆触发 + 精简提示词，验收仍由专属助理完成；`rock-task-verify` 拆成独立 skill 后，后续要换成其他核验者（人工/其他 bot）只需改绑定，不改 skill 正文。
- **自动化开关**：`autoAssignEnabled` 暂保持单开关同时控「派发 + 核验」两个 poll，不新增独立开关（后续如需再拆）。
