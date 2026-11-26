# Plan: 任务管理 Skill 选择与注入

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0239 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | approved |
| 优先级 | — |
| 创建日期 | 2026-11-20 |

> 类型：plan
> 状态：✅ 已确认（2026-11-20）
> 日期：2026-11-20

## 1. 背景

当前在 Seagull 任务管理（Work Queue）中创建/编辑任务时，无法关联 Skill。外部 agent 工具（Codex / OpenCode / DSH）通过 Rock 拉起执行任务时，无法获得执行该任务所需的 skill 指导，降低了任务执行的准确性和效率。

## 2. 目标

1. **后端**：WorkItem 支持记录关联的 skill ID 列表，创建/编辑任务时可传入
2. **前端（Seagull）**：任务创建/编辑表单增加 skill 多选组件，任务详情/列表展示已关联 skill
3. **Rock**：接收任务时解析 skill 列表，从云端拉取 skill body 并根据工具类型注入：
   - **DSH**：`ctx.skills.register()` 注册 → `tool-skill` 自动渲染
   - **Codex**：skill 文本注入到 `turn/start.input`
   - **OpenCode**：skill 文本注入到 prompt text

## 3. 执行步骤

### Step 1：后端 WorkItem Schema 扩展
- `app/backend/apps/agents/src/schemas/work-item.schema.ts`：新增 `skills?: string[]`

### Step 2：后端 Contracts 扩展
- `app/backend/apps/agents/src/modules/work-queue/contracts/work-item.types.ts`：
  `CreateWorkItemInput` / `UpdateWorkItemInput` 新增 `skills`

### Step 3：后端 Service 扩展
- `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts`：
  `create()` / `update()` 读写 `skills`

### Step 4：前端 Service 类型扩展
- `app/frontend/src/services/workQueueService.ts`：`WorkItem` + `create`/`update` 新增 `skills`

### Step 5：前端创建表单增加 Skill 多选
- `app/frontend/src/pages/WorkQueue.tsx`：
  `CreateTaskModal` Step 2 增加 skill 多选组件（从 `GET /api/skills?status=active` 加载列表）

### Step 6：前端编辑表单增加 Skill 多选
- `app/frontend/src/pages/WorkQueue.tsx`：`EditTaskModal` 增加 skill 多选（回显已有选择）

### Step 7：前端详情/行展示 Skill 列表
- `app/frontend/src/pages/WorkQueue.tsx`：`TaskDetailModal` + `WorkItemRow` 展示关联 skill 名称

### Step 8：Rock TaskSummary + 解析扩展
- `workspace/rock/packages/rock/rock-tasks/src/types.ts`：`TaskSummary` 新增 `skills`
- `workspace/rock/packages/rock/rock-tasks/src/tasks.ts`：`summaryFrom()` 解析

### Step 9：Rock Skill 拉取能力
- 新增方法 `fetchTaskSkills(taskId)`: `GET /v1/connectors/gateway/tasks/:id/skills`（connector gateway 端点，connector key 鉴权）

### Step 10：Rock launchSession 注入 Skill
- `workspace/rock/packages/rock/rock-tasks/src/index.ts`：
  - 统一从云端拉取任务关联 skill body（含 content）
  - 渲染 `<skill_content>` 块注入到任务 prompt 文本（thin-relay 委托给 codex/opencode/dsh 子进程时统一透传）

## 4. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0098 | 任务管理 Skill 选择与注入 | [链接](../requirement/REQ-0098_WORK_QUEUE_SKILL_SELECTION.md) | in-progress |

## 5. 关键影响点

- **后端 Schema**：`work_items` 集合新增 `skills` 字段
- **后端 API**：`POST /work-queue`、`PATCH /work-queue/:id` 参数扩展
- **后端 ConnectorGateway**：新增 `GET /v1/connectors/gateway/tasks/:id/skills` 端点
- **前端**：WorkQueue.tsx 创建/编辑/详情展示
- **Rock**：rock-tasks types + tasks parse + launchSession
- **文档**：无新增环境变量

## 6. 风险与依赖

- MongoDB 已有数据兼容：`skills` 为新字段，缺失时默认 `undefined`/空数组，不影响存量任务
- Skill body 网络拉取失败：Rock 侧忽略失败的 skill（log warn），不阻塞任务执行
- Codex/OpenCode/DSH prompt 注入长度：skill body 可能较长，需注意 token 预算（不做截断，由外部工具自行处理）
