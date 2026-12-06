# 开发记录：REQ-0098（任务管理 Skill 选择与注入 + 任务列表 UI 优化）

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0098_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

本次以「任务管理 Skill 选择与注入」为主线，并顺带完成「任务列表 UI 交互优化」。核心链路：Seagull 任务创建/编辑时可选择 skill（按执行 Bot 过滤 + 模糊搜索），skill ID 落库 `work_items.skills`；Rock 拉起任务时从云端拉取 skill body，统一渲染为 `<skill_content>` 块注入到任务 prompt（codex/opencode/dsh 子进程透传）。任务列表交互同步收敛：指派合并进编辑、标题点击进详情、低频操作折叠进「更多」、验收收敛为单一弹窗。

## 2. 代码改动点

### Seagull 后端

| 文件 | 改动 |
|---|---|
| `schemas/work-item.schema.ts` | 新增 `skills?: string[]`（关联 skill ID） |
| `modules/work-queue/contracts/work-item.types.ts` | `CreateWorkItemInput`/`UpdateWorkItemInput` 新增 `skills` |
| `modules/work-queue/work-queue.service.ts` | `create()`/`update()` 读写 skills；新增 `getTaskSkills()`（按 skill ID 批量返回 active skill 详情含 content）；`accept()`/`continue()` 新增可选 `reason`（此前仅 `reject` 支持） |
| `modules/work-queue/work-queue.controller.ts` | 新增 `GET :id/skills`；`accept`/`continue` body 增 `reason` |
| `modules/work-queue/work-queue.module.ts` | 注入 `Skill` model |
| `modules/connectors/gateway/connector-gateway.service.ts` | 新增 `getTaskSkills()` 委托；`toTaskDto()` 透传 `skills` |
| `modules/connectors/gateway/connector-gateway.controller.ts` | 新增 `GET gateway/tasks/:id/skills`（connector key 鉴权通道） |

### Seagull 前端

| 文件 | 改动 |
|---|---|
| `services/workQueueService.ts` | `WorkItem` 增 `skills`；`create`/`update` 增 `skills`；`accept`/`continue` 增 `reason` |
| `pages/WorkQueue.tsx` | ① 创建/编辑 skill 多选 + `SkillPicker`（按 name/slug/description 模糊搜索）② 按执行 Bot 过滤 skill（选 Bot → `getAgentSkills`；未选 → 全部 active）③ `EditTaskModal` 两步式（基础信息 → 选 Bot + skill），指派合并进编辑，移除独立「指派」按钮 ④ 标题可点击进详情（移除「详情」按钮）+ `MoreActionsMenu`（⋯ 折叠低频操作）⑤ 移除 `BotActionModal`（换 Bot/交接）⑥ 新增 `ReviewModal`（验收通过/驳回/继续执行 + 操作备注）⑦ `ReasonModal` 简化为仅阻塞 |

### Rock（workspace/rock）

| 文件 | 改动 |
|---|---|
| `packages/rock/rock-tasks/src/types.ts` | `TaskSummary` 新增 `skills?: TaskSkill[]`（id + name） |
| `packages/rock/rock-tasks/src/tasks.ts` | `summaryFrom()` 解析 skills 数组（兼容 id/name 对象或纯 id 字符串） |
| `packages/rock/rock-tasks/src/index.ts` | 新增 `fetchTaskSkills()`（拉取 `GET /v1/connectors/gateway/tasks/:id/skills`）；`launchSession()` 统一将 skill body 渲染为 `<skill_content>` 块注入任务 prompt（thin-relay 委托给 codex/opencode/dsh 子进程时透传） |

### 文档

| 文件 | 改动 |
|---|---|
| `docs/rules/UI.md` | 新增「列表主标题/名称可点击进入详情，不单独放详情按钮」+ §8 检查点 |
| `docs/requirement/REQ-0098_WORK_QUEUE_SKILL_SELECTION.md` | 新建 |
| `docs/plan/WORK_QUEUE_SKILL_SELECTION_PLAN.md` | 新建 |

## 3. 关键设计决策

1. **Skill 注入统一走 prompt 文本**（而非 `ctx.skills.register()`）：Rock thin-relay 模型下，外部工具（codex/opencode/dsh-sdk）是通过 `tool-subagent` 拉起的**独立子进程**，thin-relay agent 上的运行时 skill 注册无法传播到子进程。因此统一把 skill body 渲染为 `<skill_content>` 块注入任务 prompt，三种后端透传均生效。

2. **Skill 拉取走 connector gateway 通道**：Rock 通过 `GET /v1/connectors/gateway/tasks/:id/skills`（connector key 鉴权）而非 JWT 保护的 `/api/work-queue/:id/skills`，与现有 `gateway/tasks` 通道一致。

3. **skill 过滤绑定执行 Bot**：创建/编辑时「已选 Bot → 仅展示该 agent 绑定的 skill；未选 Bot → 全部 active skill」，避免展示与执行者无关的 skill。

4. **指派合并进编辑**：因 skill 与执行 Bot 强相关，选 Bot 与选 skill 须在同一界面；编辑改两步式（与创建一致），保存时若 Bot 变化则额外调用 `assign`（保持状态不变）。

## 4. 验证

- Seagull 后端 agents `tsc --noEmit` 通过。
- Seagull 前端 `tsc --noEmit` 通过。
- Rock `rock-tasks` oxlint 0 warnings/0 errors + `tsc --noEmit` 通过。
- 现有 `work-queue.service.spec.ts` 兼容（`accept`/`continue` 新增参数为可选、带默认值）。

## 5. 踩坑记录

- **Rock URL 构造**：`fetchTaskSkills` 初始误用 `url.replace(/\/tasks$/, '')/work-queue/...`，会把 connector gateway 路径拼错；应为 `GET /v1/connectors/gateway/tasks/:id/skills`（connector key 通道），而非 JWT 保护的 `/api/work-queue`。
- **Rock lint**：`taskPrompt` 里 `as const` 赋值给 string、`parseTaskSkills` 调两次导致 `exactOptionalPropertyTypes` 报错、`const` 误写进 class body —— 均已修正。
- **编辑回显 vs 切换清空**：编辑时 skill 回显需保留已有选择，故「清空已选 skill」放在 Bot 单选 `onChange` 而非 `useEffect`（避免首次进入 Step 2 就清空回显）。

## 6. 关联 Fix

（暂无）
