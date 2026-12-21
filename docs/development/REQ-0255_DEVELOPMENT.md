# Development: REQ-0255_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0255_DEVELOPMENT |
| 关联 Requirement | [REQ-0255](../requirement/REQ-0255_TASK_NUMBERING.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [TASK_MANAGEMENT_OPTIMIZATION_PLAN](../plan/TASK_MANAGEMENT_OPTIMIZATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d65e2b570ffebGDGEvNEucxjP6 |
| 开发日期 | 2026-12-22 |
| 状态 | 已完成 |

## 2. 实现摘要

为 `task` 增加人类可读编号 `<项目slug>-<1位字母><4位数字>`（如 `seagull-A0001`），电子表格式：数字 0001→9999 递增，满 9999 后字母 A→Z 进位（`A9999`→`B0001`），单项目容量上限 26×9999；requirement 不编号。

核心思路：复用 root backend 既有的原子计数器端点 `projects/:id/reserve-number`（`findOneAndUpdate` pipeline 原子自增，防并发撞号），新增 `kind: 'task'` 分支落 `taskSeq` 字段并返回项目 `slug`；work-queue 服务在 `create()` 时经 `InternalApiClient` 取原始序号，本地做「字母 + 数字」格式化与 `slug` 拼接，写入 `work_items.number`（稀疏唯一索引兜底）。任务号在 `task.create` 工具返回与前端列表/详情展示。

## 3. 代码改动点

### 后端（root backend）

| 文件 | 改动说明 |
|------|----------|
| `app/backend/src/shared/schemas/project.schema.ts` | `Project` 增 `taskSeq: number`（`@Prop({ default: 0 })`），与 `planSeq`/`reqSeq` 同构 |
| `app/backend/src/modules/projects/projects.controller.ts` | `reserve-number` body `kind` 收窄联合放宽为 `'plan' \| 'requirement' \| 'task'`，校验信息同步 |
| `app/backend/src/modules/projects/projects.service.ts` | `reserveNumber` 字段映射加 `taskSeq`；`kind==='task'` 时返回项目 `slug`、`numbers` 为原始序号字符串（不套 PLAN/REQ 前缀）；返回类型增 `slug?` |

### 后端（agents 服务）

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/schemas/work-item.schema.ts` | `WorkItem` 增 `number?: string`；`WorkItemSchema.index({ number: 1 }, { unique: true, sparse: true })`（requirement 无 number，稀疏唯一） |
| `app/backend/apps/agents/src/modules/tools/internal-api-client.service.ts` | `reserveNumber` body `kind` 联合加 `'task'` |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.module.ts` | `providers` 增 `InternalApiClient`（无依赖、无循环依赖） |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | 构造器注入 `InternalApiClient`（第 5 参）；`create()` 对 `isTask` 调 `assignTaskNumber()`；新增私有 `assignTaskNumber(projectId)`：取号→`letterIndex=floor((n-1)/9999)`（>25 报错）→`letter=fromCharCode(65+letterIndex)`→`digits=pad4(((n-1)%9999)+1)`→`${slug||projectId}-${letter}${digits}` |
| `app/backend/apps/agents/src/modules/tools/builtin/task-tool-handler.service.ts` | `toSummary` 增 `number: doc?.number` |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.spec.ts` | 增 `mockInternalApiClient` helper；全部 `new WorkQueueService(...)` 补第 5 参；新增 4 用例：task 生成 `slug-A0001`、requirement 不编号、9999→A9999 / 10000→B0001 进位、容量超限报错 |
| `app/backend/src/modules/projects/projects.service.spec.ts` | 增 `reserveNumber` `kind:'task'` 用例（taskSeq 自增 + slug 返回 / 无 slug 回退 / plan 前缀不回归） |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/services/workQueueService.ts` | `WorkItem` 接口增 `number?: string` |
| `app/frontend/src/pages/WorkQueue.tsx` | `WorkItemRow` 卡片头 + `TaskDetailModal` 信息区展示 `number`（`font-mono`，仅 task 有值） |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `projects.taskSeq` | 新增计数器字段，存「已用最大编号」，默认 0 |
| `work_items.number` | 新增可选字段 + 稀疏唯一索引（requirement 无值不参与唯一性） |

## 4. 验证结果

- [x] 单元测试通过（`work-queue.service.spec.ts` 46 例、`projects.service.spec.ts` + `slugify.spec.ts` 9 例，全绿）
- [x] TypeScript 通过（backend 改动文件无类型错误；仅存 `mcp-client.controller.ts` 4 处既有 TS4053，与本次无关；frontend `tsc --noEmit` 干净）
- [x] 功能验证通过（编号格式 `seagull-A0001`、9999→A9999、10000→B0001 进位、requirement 不编号、容量超限报错均经单测覆盖）

验证说明：编号算法单测覆盖 `A0001` 起号、`9999→A9999`、`10000→B0001` 进位边界；root `reserveNumber` 沿用既有原子 pipeline，`kind:'task'` 分支返回原始序号 + slug，并发安全由 `findOneAndUpdate` 原子性保证。

## 5. 踩坑记录

- **worktree 冲突（重要）**：REQ-0255 与 REQ-0256 被派发到同一 Plan 分支 `PLAN-0304/feat/task-management-optimization`，worktree 目录由分支名派生，两者落到同一目录 `PLAN-0304-feat-task-management-optimization`，且共享 4 个文件（`work-item.schema.ts`、`work-queue.service.ts`、`work-queue.service.spec.ts`、`task-tool-handler.service.ts`）。REQ-0256 子代理（`req-0256-audit`）在本次开发期间仍在同目录写文件。本次改动为「可分离的增量 hunk」，与 REQ-0256 的审计改动无重叠；提交时按文件/hunk 精确 `git add`，避免连带提交 REQ-0256 未完成内容。建议后续派发按 task 维度隔离 worktree（避免按分支名派生目录导致撞车）。
- **`WorkQueueService` 构造器第 5 参**：spec 中有 ~11 处直接 `new WorkQueueService(...)` 4 参调用，需逐一补 `InternalApiClient`（其中 2 处为 REQ-0256 后加用例，格式化略异，`replaceAll` 未命中，需单独修复）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
