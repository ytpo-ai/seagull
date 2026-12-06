# 开发记录：REQ-0065（领取→指派 + roleTier + 权限 gate）

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0065_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

修复任务分发「领取」链路的功能性 Bug：管理台「领取」按钮调 `claim(id, me)` 不传 `roleTier` 且把人类 id 当执行者，导致必然 403 与执行者语义错位。改为「指派执行 Bot」（复用 `listEmployeeBots` 下拉 → `assign`），`claim` 仅留给 agent 侧主动拉取；动作按钮按当前用户权限 gate（仅 assignee 见「验收通过/驳回/继续」，仅 executor 见「提交验收」）。

## 2. 代码改动点

### Seagull 后端

| 文件 | 改动 |
|---|---|
| `app/backend/.../work-queue/work-queue.service.ts` | `claim` 注释明确仅 agent 侧（需 roleTier），人/HR 用 assign |

### Seagull 前端

| 文件 | 改动 |
|---|---|
| `app/frontend/src/pages/WorkQueue.tsx` | 移除「领取」；新增「指派执行 Bot」入口（BotActionModal → assign）；动作按 `isAssignee`/`isExecutor` 权限 gate |

## 3. 验证

- 后端 `work-queue.service.spec.ts` 28 测试通过。
- 前端 `tsc --noEmit` 通过。

## 4. 踩坑记录

- `claim` 的角色门槛（`canClaim`）要求 roleTier ∈ core_kernel/manager/executor，人类管理台没有 roleTier 概念，故 claim 不应出现在管理台；语义上「人指派 bot」走 `assign`，`claim` 是 agent 主动拉取。

## 5. 关联 Fix

（暂无）
