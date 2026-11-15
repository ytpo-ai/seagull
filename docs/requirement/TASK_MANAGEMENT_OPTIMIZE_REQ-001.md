# Requirement: TASK_MANAGEMENT_OPTIMIZE_REQ-001

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | TASK_MANAGEMENT_OPTIMIZE_REQ-001 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（任务管理优化） |
| 所属 Plan | [TASK_MANAGEMENT_OPTIMIZE](../plan/TASK_MANAGEMENT_OPTIMIZE.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | done |
| 创建日期 | 2026-11-15 |
| 最后更新 | 2026-11-15 |

## 2. 需求描述

### 2.1 背景

任务管理当前位于"智能体管理"导航组下，新建任务为单步弹窗，项目和验收人均为自由文本输入。需要做以下优化：
- 将任务管理从智能体管理组中独立为顶级导航
- 新建任务改为两步向导（基础信息 + 任务分配）
- 项目和负责人改为下拉选择
- 验收人文案统一改为负责人

### 2.2 目标

1. 导航独立：`任务管理` 独立为顶级导航组，`任务队列 → /work-queue`
2. 新建任务分两步：
   - Step 1 基础信息：类型、标题、描述、项目（下拉）、负责人（下拉选人类员工）
   - Step 2 任务分配：选择负责人绑定的 Bot 执行，可跳过
3. 项目下拉数据来自 `projectService.getProjects()`
4. 负责人下拉数据来自 `employeeService.getEmployeesByOrganization({ type: 'human' })`
5. 文案统一：所有 `验收人` → `负责人`，`owner` 显示标签改为 `执行者`
6. 后端支持创建时传入 `owner`：若有 owner 则初始状态 `in-progress`，否则 `pending`

## 3. 验收条件

- [x] 侧边栏出现独立的"任务管理"导航组
- [x] "任务队列"从"智能体管理"移除
- [x] 新建任务弹窗包含两步向导
- [x] 基础信息步骤：项目为下拉选择
- [x] 基础信息步骤：负责人为下拉选人类员工
- [x] 任务分配步骤：显示负责人绑定的 Bot
- [x] 任务分配步骤：可跳过
- [x] 列表和执行者/负责人标签更新
- [x] 创建时传入 owner 后，任务直接进入执行中状态

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/frontend/src/components/Layout.tsx` | 新增"任务管理"导航组，移除 Queue |
| `app/frontend/src/pages/WorkQueue.tsx` | 两步向导模态框，项目/负责人下拉，Bot 查询 |
| `app/frontend/src/services/workQueueService.ts` | create 接口新增 owner |
| `app/backend/.../work-item.types.ts` | CreateWorkItemInput 新增 owner |
| `app/backend/.../work-queue.service.ts` | create 支持 owner，设定初始状态 |

## 5. Fix 记录

（暂无）