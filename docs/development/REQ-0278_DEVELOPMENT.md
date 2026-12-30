# Development: REQ-0278_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0278_DEVELOPMENT |
| 关联 Requirement | [REQ-0278](../requirement/REQ-0278_WORK_QUEUE_ASSIGNEE_FILTER.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_QUEUE_UI_SIMPLIFY_PLAN](../plan/WORK_QUEUE_UI_SIMPLIFY_PLAN.md)（PLAN-0313） |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d3961be26ffeNUfCLMSmcXqU58 |
| 开发日期 | 2026-12-30 |
| 状态 | 已完成 |

## 2. 实现摘要

按 REQ-0278 为「工作」页（`/work-queue`）新增「按负责人筛选」能力（列表 + 看板同步）：

1. **后端**：`work-queue.controller.ts` 的 `list()` 增加 `@Query('assignee') assignee?: string` 并透传给 `workQueueService.list({ ..., assignee })`；服务层 `list()` 已支持 `filter.assignee`，未改 service。
2. **前端 service**：`workQueueService.list()` 的 filters 增加 `assignee?: string`，经 `params` 透传到 `GET /work-queue`。
3. **前端页面**：`WorkQueue.tsx` 新增 `assigneeFilter` state + 工具条「负责人」`<Select>`（选项来自 `useWorkItemNameMaps` 暴露的 `employees`，即复用已有 `queryKeys.employees.human` 人类员工查询），默认「全部负责人」；列表 `list()` 查询与看板 `BoardColumn` 查询均在 queryKey 和请求参数透传 `assignee`；筛选变化时列表回到第 1 页，空态提示纳入负责人筛选条件。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/work-queue/work-queue.controller.ts` | `list()` 新增 `@Query('assignee') assignee?: string` 并传入 `workQueueService.list({ ..., assignee })` |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.controller.spec.ts` | 新增 controller 单测：`GET /work-queue?assignee=...` 透传 `assignee` 到 service |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/services/workQueueService.ts` | `list()` filters 类型增加 `assignee?: string` 透传 |
| `app/frontend/src/hooks/use-work-item-name-maps.ts` | 返回值新增 `employees: employeeQuery.data \|\| []`（复用已有 `EmployeeType.HUMAN` 员工查询） |
| `app/frontend/src/pages/WorkQueue.tsx` | 新增 `assigneeFilter` state 与「负责人」`<Select>`（含「全部负责人」空选项）；列表 `list()`、`BoardColumn` 查询 key / 参数透传 `assignee`；page 重置于筛选依赖；空态判断纳入 `assigneeFilter` |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 无迁移；`assignee` 字段已存在，`GET /work-queue` 新增可选查询参数（向后兼容） |

## 4. 验证结果

- [x] 单元测试通过
- [x] Lint / TypeCheck 通过
- [x] 功能验证通过
- 验证说明：
  - 后端单测：`jest apps/agents/src/modules/work-queue/work-queue.{controller,service}.spec.ts --runInBand` → 2 套件 / 64 用例全绿（含新增 controller assignee 透传用例）。
  - 后端类型检查：`tsc -p apps/agents/tsconfig.app.json --noEmit` 通过；ESLint 改动文件无告警。
  - 前端构建：`npm run build`（`tsc && vite build`）通过。

## 5. 踩坑记录

- 负责人下拉复用 `useWorkItemNameMaps` 内已缓存的 `employeeQuery`（`queryKeys.employees.human`），通过 hook 额外暴露 `employees` 避免重复发起员工查询。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
