# 任务管理功能优化

## 1. 背景

将任务管理从智能体管理组中独立，优化新建任务流程为两步向导，提升用户体验。

## 2. 执行步骤

### Step 1 — 导航独立
- **文件**: `app/frontend/src/components/Layout.tsx`
- 从 `groupedNavigation[0]`（智能体管理）移除 `Queue`
- 新增顶级导航组 `任务管理`，入口 `任务队列 → /work-queue`
- 图标：`ClipboardDocumentListIcon`

### Step 2 — 新建任务两步向导
- **文件**: `app/frontend/src/pages/WorkQueue.tsx`
- 原单步弹窗改为两步：
  - **Step 1 基础信息**：类型、标题、描述、项目（下拉）、负责人（下拉选人）
  - **Step 2 任务分配**：选择负责人绑定的 Bot，可跳过
- 文案：`验收人` → `负责人`

### Step 3 — 后端适配
- **文件**: `app/backend/apps/agents/src/modules/work-queue/`
- `CreateWorkItemInput` 新增 `owner` 字段
- 创建时若有 `owner`：任务状态设为 `in-progress`
- 创建时若无 `owner`：任务状态保持 `pending`

### Step 4 — 前端 Service 适配
- **文件**: `app/frontend/src/services/workQueueService.ts`
- create payload 新增 `owner` 字段

## 3. 影响范围

| 层级 | 文件 | 改动类型 |
|------|------|----------|
| 前端 | `Layout.tsx` | 导航结构变更 |
| 前端 | `WorkQueue.tsx` | 页面重构（新建弹窗改为两步向导） |
| 前端 | `workQueueService.ts` | create 接口新增 owner |
| 后端 | `work-item.types.ts` | DTO 新增 owner |
| 后端 | `work-queue.service.ts` | create 逻辑适配 |

## 4. 风险

- **低风险**：均为增量修改，不改动现有流程逻辑
- 数据库无需变更（`owner` 字段已存在）

## 5. Requirement 拆解

| ID | 描述 | 状态 |
|----|------|------|
| REQ-TASK-OPT-01 | 导航独立：任务管理从智能体管理组独立 | ✅ done |
| REQ-TASK-OPT-02 | 新建任务改为两步向导（基础信息 + 任务分配） | ✅ done |
| REQ-TASK-OPT-03 | 项目改为下拉选择 | ✅ done |
| REQ-TASK-OPT-04 | 负责人改为下拉选人 | ✅ done |
| REQ-TASK-OPT-05 | 验收人文案统一改为负责人 | ✅ done |
| REQ-TASK-OPT-06 | 后端支持创建时传入 owner | ✅ done |