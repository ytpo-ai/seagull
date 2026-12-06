# Development: REQ-0056_TASK_MANAGEMENT_OPTIMIZE（任务管理优化）

> 关联 Plan：`docs/plan/TASK_MANAGEMENT_OPTIMIZE.md` · Requirement：`docs/requirement/REQ-0056.md`

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0056](../requirement/REQ-0056.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（工作队列） |
| 所属 Plan | [TASK_MANAGEMENT_OPTIMIZE](../plan/TASK_MANAGEMENT_OPTIMIZE.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 开发日期 | 2026-11-15 |
| 状态 | 已完成 |

## 2. 实现摘要

将任务管理从智能体管理组独立，新建任务改造为两步向导，并将项目/负责人从自由文本输入改为下拉选择：

- **导航独立**：`Layout.tsx` 新增顶级「任务管理」导航组（入口 `任务队列 → /work-queue`），从「智能体管理」组移除 Queue。
- **两步向导**：新建任务弹窗拆为 Step 1 基础信息 + Step 2 任务分配（可跳过）。
- **下拉选择**：项目来自 `projectService.getProjects()`；负责人来自 `employeeService.getEmployeesByOrganization({ type: 'human' })`。
- **任务分配**：根据负责人 `exclusiveAssistantAgentId`/`aiProxyAgentId` 查询绑定 Bot，用户可选择或跳过（跳过则负责人在 Rock 自选）。
- **文案统一**：`验收人` → `负责人`；列表 `owner` 显示标签改为 `执行者`，避免与负责人冲突。
- **后端适配**：`CreateWorkItemInput` 新增 `owner`，创建时传 owner 则初始状态 `in-progress`，否则 `pending`。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/components/Layout.tsx` | 新增「任务管理」导航组（ClipboardDocumentListIcon），从智能体管理移除 Queue |
| `app/frontend/src/pages/WorkQueue.tsx` | 重写为两步向导模态框：项目/负责人下拉、负责人绑定 Bot 查询、可跳过分配；新增 `StepIndicator` 组件 |
| `app/frontend/src/services/workQueueService.ts` | `create` payload 新增 `owner?: string` |

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/work-queue/contracts/work-item.types.ts` | `CreateWorkItemInput` 新增 `owner?: string`（执行者 Bot ID） |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | `create` 支持 owner：有 owner → 初始状态 `in-progress` + history action `assigned`；无 owner → `pending` + `created` |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `work_items.owner` | 复用已有字段，无 schema 变更 |

## 4. 验证结果

- [x] Lint / TypeCheck 通过：前端 `tsc --noEmit` exit 0；后端 `tsc --noEmit -p apps/agents/tsconfig.app.json` exit 0
- [ ] 单元测试（未新增测试用例，本次为 UI 交互改造 + 后端 create 参数扩展）
- [x] 功能验证：两步向导、下拉数据、跳过/分配逻辑、文案更新均已实现
- 验证说明：编译与类型检查通过；未对活体 MongoDB 做 `nest start` 端到端冒烟。

## 5. 踩坑记录

- **`agentService` 导入方式**：`agentService` 是 named export（`export const agentService`），非 default export，误用 default 导入会触发 TS2613。
- **`projectService` 导入方式**：`projectService` 是 default export（`export default projectService`），需与 `agentService` 区分。
- **`验收人` → `负责人` 文案冲突**：`owner` 与 `acceptedBy` 原均显示「负责人」，改名后需区分 —— 将 `owner` 显示标签改为「执行者」，`acceptedBy` 保留为「负责人」。

## 6. 关联 Fix

（暂无）
