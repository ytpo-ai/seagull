# REQ-0098：任务管理 Skill 选择与注入

> 全局编号：REQ-0098
> 状态：in-review
> 所属 Plan：[WORK_QUEUE_SKILL_SELECTION_PLAN](../plan/WORK_QUEUE_SKILL_SELECTION_PLAN.md)
## 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0098 |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 需求背景

Seagull 的任务管理（Work Queue）在创建/编辑任务时无法选择 Skill。外部 agent 工具（Codex / OpenCode / DSH）执行任务时，无法获取 agent 绑定的 skill 来指导任务执行。

## 2. 需求目标

1. **后端**：WorkItem（`work_items` 集合）支持记录任务关联的 skill ID 列表
2. **前端**：任务创建/编辑表单中提供 skill 多选组件，任务详情/列表展示已关联的 skill
3. **Rock**：接收任务时解析 skill 列表，启动 agent 工具前从云端拉取 skill body 并注入到任务 prompt 文本（thin-relay 委托给 codex/opencode/dsh 子进程时统一透传）

## 3. 验收条件

- [ ] 后端 `WorkItem` schema 新增 `skills?: string[]` 字段
- [ ] 后端 `CreateWorkItemInput` / `UpdateWorkItemInput` 支持 `skills` 字段
- [ ] 后端 `create()` / `update()` 正确读写 `skills`
- [ ] 前端 `CreateTaskModal`（新建任务 Step 2）可搜索/多选可用的 active skill
- [ ] 前端 `CreateTaskModal`：选中执行 Bot 时仅展示该 agent 绑定的 skill，未选 Bot 展示全部 active skill；切换 Bot 时重置已选与搜索
- [ ] 前端 `EditTaskModal` 可编辑已关联的 skill（回显已有选择）；任务已绑定执行 Bot 时仅展示该 agent 绑定的 skill
- [ ] 前端 skill 选择提供模糊搜索框（按 name / slug / description）
- [ ] 前端 `TaskDetailModal` / `WorkItemRow` 展示任务关联的 skill 名称列表
- [ ] Rock `TaskSummary` 类型新增 `skills` 字段，解析层正确提取
- [ ] Rock `launchSession` 从云端拉取任务关联的 skill body（含 content）
- [ ] Rock 将 skill content 渲染为 `<skill_content>` 块，注入到任务 prompt 文本（thin-relay 委托给 codex/opencode/dsh 子进程时统一透传，无需依赖 DSH 的 `ctx.skills` 运行时注册）

## 4. 技术约束

- Skill 列表来源：`GET /api/skills?status=active`（后端已有端点）
- Skill body 来源：`GET /v1/connectors/gateway/tasks/:id/skills`（新增 connector gateway 端点，connector key 鉴权通道）
- Codex/OpenCode/DSH 的任务 text 注入使用统一的 `<skill_content>` 块格式（对齐 DSH `renderSkillContent()` 结构）
- 不修改 Schedule schema（本次不涉及定时调度）
- 不修改 Rock BotDefinition（本次不涉及 bot 级别 skill 绑定）

## 5. 影响范围

| 层次 | 模块 | 说明 |
|------|------|------|
| 后端 Schema | `app/backend/apps/agents/src/schemas/work-item.schema.ts` | 新增 `skills` 字段 |
| 后端 Contracts | `app/backend/apps/agents/src/modules/work-queue/contracts/work-item.types.ts` | `CreateWorkItemInput` / `UpdateWorkItemInput` 新增 `skills` |
| 后端 Service | `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | `create()` / `update()` 读写 `skills` |
| 前端 Service | `app/frontend/src/services/workQueueService.ts` | `WorkItem` / `create` / `update` 新增 `skills` |
| 前端 Page | `app/frontend/src/pages/WorkQueue.tsx` | 表单 + 详情 + 行展示 |
| Rock Types | `workspace/rock/packages/rock/rock-tasks/src/types.ts` | `TaskSummary` 新增 `skills` |
| Rock Parse | `workspace/rock/packages/rock/rock-tasks/src/tasks.ts` | `summaryFrom()` 解析 `skills` |
| Rock Launch | `workspace/rock/packages/rock/rock-tasks/src/index.ts` | `launchSession()` 拉取并注入 skill |
