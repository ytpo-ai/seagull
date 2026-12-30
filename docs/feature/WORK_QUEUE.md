# Work Queue（工作队列 / 任务列表与分发）

> 独立功能模块：多 agent 协作的「义务传递」——需求/任务条目、状态机、任务分发（指派/领取/执行 Bot 生命周期）。
> 上游产品文档：[DECISIONS D-028 / D-029 / D-030](../product/DECISIONS.md) · [ENUMS_AND_STATES §12](../product/ENUMS_AND_STATES.md)
> 技术设计：[WORK_QUEUE.MD](../technical/WORK_QUEUE.MD)

## 需求追溯

| Plan | Requirement | Development | Fix |
|------|-------------|-------------|-----|
| [SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN](../plan/SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN.md) | [REQ-0017 工作队列](../requirement/REQ-0017_WORK_QUEUE.md) | [开发记录](../development/REQ-0017_DEVELOPMENT.md) | — |
| [SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN](../plan/SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN.md) | [REQ-0018 领取端点 + claim 租约](../requirement/REQ-0018_TASK_CLAIM_ENDPOINT.md) | [开发记录](../development/REQ-0018_DEVELOPMENT.md) | — |
| [TASK_MANAGEMENT_OPTIMIZE](../plan/TASK_MANAGEMENT_OPTIMIZE.md) | [REQ-0056 任务管理优化](../requirement/REQ-0056.md) | [开发记录](../development/REQ-0056_DEVELOPMENT.md) | — |
| [TASK_QUEUE_INTERACTION_EVENT_PLAN](../plan/TASK_QUEUE_INTERACTION_EVENT_PLAN.md) | [REQ-0057 状态收敛 + 按状态交互](../requirement/REQ-0057_STATUS_CONVERGE.md) | — | — |
| | [REQ-0058 事件→任务关联 + 任务详情展示事件](../requirement/REQ-0058_EVENT_TASK_DETAIL.md) | — | — |
| [TASK_MANAGEMENT_P0_PLAN](../plan/TASK_MANAGEMENT_P0_PLAN.md) | [REQ-0060 字段重命名 + 执行 Bot 补展示](../requirement/REQ-0060_FIELD_RENAME.md) | — | — |
| | [REQ-0061 create() 需求类型守卫](../requirement/REQ-0061_REQUIREMENT_CREATE_GUARD.md) | — | — |
| [TASK_MANAGEMENT_EDIT_DELETE_PLAN](../plan/TASK_MANAGEMENT_EDIT_DELETE_PLAN.md) | [REQ-0063 条目编辑](../requirement/REQ-0063_EDIT.md) | — | — |
| | [REQ-0064 条目软删除](../requirement/REQ-0064_SOFT_DELETE.md) | — | — |
| [TASK_MANAGEMENT_P0B_PLAN](../plan/TASK_MANAGEMENT_P0B_PLAN.md) | [REQ-0065 领取→指派 + roleTier + 权限 gate](../requirement/REQ-0065_ASSIGN_CLAIM_PERMISSION.md) | [开发记录](../development/REQ-0065_DEVELOPMENT.md) | — |
| [TASK_MANAGEMENT_STATE_FLOW_PLAN](../plan/TASK_MANAGEMENT_STATE_FLOW_PLAN.md) | [REQ-0066 状态机收敛 + 创建预分配](../requirement/REQ-0066_STATE_MACHINE_CREATE.md) | [开发记录](../development/REQ-0066_DEVELOPMENT.md) | — |
| | [REQ-0067 驳回/阻塞 reason + 生命周期 UI](../requirement/REQ-0067_REASON_LIFECYCLE.md) | [开发记录](../development/REQ-0067_DEVELOPMENT.md) | — |
| [TASK_MANAGEMENT_UI_REWRITE_PLAN](../plan/TASK_MANAGEMENT_UI_REWRITE_PLAN.md) | [REQ-0068 WorkQueue.tsx 全面重写](../requirement/REQ-0068_WORKQUEUE_UI_REWRITE.md) | [开发记录](../development/REQ-0068_DEVELOPMENT.md) | — |
| [TASK_MANAGEMENT_ENHANCEMENT_PLAN](../plan/TASK_MANAGEMENT_ENHANCEMENT_PLAN.md) | [REQ-0070 需求拆解 + 字段 + 通知联动](../requirement/REQ-0070_BREAKDOWN_FIELDS_NOTIFY.md) | [开发记录](../development/REQ-0070_DEVELOPMENT.md) | — |
| [WORK_QUEUE_SKILL_SELECTION_PLAN](../plan/WORK_QUEUE_SKILL_SELECTION_PLAN.md) | [REQ-0098 任务 Skill 选择与注入 + 任务列表 UI 优化](../requirement/REQ-0098_WORK_QUEUE_SKILL_SELECTION.md) | [开发记录](../development/REQ-0098_DEVELOPMENT.md) | — |
| [TASK_MANAGEMENT_BOT_COMPLETED_STATE_PLAN](../plan/TASK_MANAGEMENT_BOT_COMPLETED_STATE_PLAN.md) | [REQ-0099 任务管理新增 bot-completed 状态](../requirement/REQ-0099_BOT_COMPLETED_STATE.md) | [开发记录](../development/REQ-0099_DEVELOPMENT.md) | — |
| [TASK_MANAGEMENT_BOARD_PLAN](../plan/TASK_MANAGEMENT_BOARD_PLAN.md) | [REQ-0101 blocked 状态 → isBlocked 标志](../requirement/REQ-0101_BLOCKED_AS_FLAG.md) | [开发记录](../development/REQ-0101_DEVELOPMENT.md) | — |
| | [REQ-0102 Seagull 任务看板](../requirement/REQ-0102_SEAGULL_TASK_BOARD.md) | [开发记录](../development/REQ-0102_DEVELOPMENT.md) | — |
| | [REQ-0103 Rock 任务看板](../requirement/REQ-0103_ROCK_TASK_BOARD.md) | [开发记录](../development/REQ-0103_DEVELOPMENT.md) | — |
| [WORK_QUEUE_LIST_BOARD_REFINEMENT_PLAN](../plan/WORK_QUEUE_LIST_BOARD_REFINEMENT_PLAN.md) | [REQ-0106 工作队列列表/看板界面收敛](../requirement/REQ-0106_WORK_QUEUE_LIST_BOARD_REFINEMENT.md) | — | — |
| [ROCK_WORK_QUEUE_UI_REPLICA_PLAN](../plan/ROCK_WORK_QUEUE_UI_REPLICA_PLAN.md) | [REQ-0107 Rock 工作队列 UI 复刻](../requirement/REQ-0107_ROCK_WORK_QUEUE_UI_REPLICA.md) | — | — |
| [SKILL_MD_EDITOR_PLAN](../plan/SKILL_MD_EDITOR_PLAN.md) | [REQ-0218 任务描述编辑 Markdown 化](../requirement/REQ-0218_TASK_DESCRIPTION_MD_EDITOR.md) | [开发记录](../development/REQ-0218_DEVELOPMENT.md) | — |
| [NUMBER_RESERVE_TOOL_PLAN](../plan/NUMBER_RESERVE_TOOL_PLAN.md) | [REQ-0222 编号计数器 + number.reserve 工具](../requirement/REQ-0222_NUMBER_RESERVE_TOOL.md) | [开发记录](../development/REQ-0222_DEVELOPMENT.md) | — |
| | [REQ-0223 规则文档回退协议更新](../requirement/REQ-0223_NUMBERING_FALLBACK_RULES.md) | [开发记录](../development/REQ-0223_DEVELOPMENT.md) | — |
| [TASK_MANAGEMENT_OPTIMIZATION_PLAN](../plan/TASK_MANAGEMENT_OPTIMIZATION_PLAN.md) | [REQ-0255 任务编号（slug + 字母 + 数字）](../requirement/REQ-0255_TASK_NUMBERING.md) | [开发记录](../development/REQ-0255_DEVELOPMENT.md) | — |
| | [REQ-0256 状态流转审计 + bot 自报完成](../requirement/REQ-0256_STATUS_TRANSITION_AUDIT.md) | [开发记录](../development/REQ-0256_DEVELOPMENT.md) | — |
| [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md) | [REQ-0260 Rock 专属助理自动派发](../requirement/REQ-0260_ROCK_ASSISTANT_AUTO_DISPATCH.md) | [开发记录](../development/REQ-0260_DEVELOPMENT.md) | — |
| | [REQ-0261 完工核验](../requirement/REQ-0261_TASK_COMPLETION_VERIFY.md) | [开发记录](../development/REQ-0261_DEVELOPMENT.md) | — |
| | [REQ-0262 project.show 工具](../requirement/REQ-0262_PROJECT_SHOW_TOOL.md) | [开发记录](../development/REQ-0262_DEVELOPMENT.md) | — |
| | [REQ-0270 拆分派发/验收 skill + 精简编排提示词](../requirement/REQ-0270_SPLIT_DISPATCH_VERIFY_SKILL.md) | [开发记录](../development/REQ-0270_DEVELOPMENT.md) | — |
| [WORK_DETAIL_PAGE_OPTIMIZATION_PLAN](../plan/WORK_DETAIL_PAGE_OPTIMIZATION_PLAN.md) | [REQ-0263 Seagull 工作队列详情页优化](../requirement/REQ-0263_SEAGULL_WORK_DETAIL_PAGE.md) | [开发记录](../development/REQ-0263_DEVELOPMENT.md) | — |
| | [REQ-0264 Rock 任务面板详情页优化](../requirement/REQ-0264_ROCK_WORK_DETAIL_PAGE.md) | [开发记录](../development/REQ-0264_DEVELOPMENT.md) | — |
| | [REQ-0267 Seagull 任务详情 UI 细节优化](../requirement/REQ-0267_SEAGULL_WORK_DETAIL_UI_POLISH.md) | [开发记录](../development/REQ-0267_DEVELOPMENT.md) | — |
| | [REQ-0268 Rock 任务详情抽屉对齐](../requirement/REQ-0268_ROCK_WORK_DETAIL_UI_POLISH.md) | [开发记录](../development/REQ-0268_DEVELOPMENT.md) | — |
| [ROCK_ASSISTANT_MCP_CHANNEL_PLAN](../plan/ROCK_ASSISTANT_MCP_CHANNEL_PLAN.md) | [REQ-0265 云端 /v1/bots/:agentBotId/mcp 路由](../requirement/REQ-0265_ASSISTANT_DIRECT_MCP_ROUTE.md) | [开发记录](../development/REQ-0265_DEVELOPMENT.md) | — |
| | [REQ-0266 Rock 专属助理 MCP 接线 + 卡片开关](../requirement/REQ-0266_ROCK_ASSISTANT_MCP_CARD.md) | [开发记录](../development/REQ-0266_DEVELOPMENT.md) | — |
| [SWEEP_STALLED_RETRY_CAP_PLAN](../plan/SWEEP_STALLED_RETRY_CAP_PLAN.md) | [REQ-0275 sweepStalled 自动重派上限](../requirement/REQ-0275_SWEEP_STALLED_RETRY_CAP.md) | [开发记录](../development/REQ-0275_DEVELOPMENT.md) | — |
| [ROCK_WORKFLOW_CONFIG_DRAWER_PLAN](../plan/ROCK_WORKFLOW_CONFIG_DRAWER_PLAN.md) | [REQ-0276 Rock 工作流程配置抽屉](../requirement/REQ-0276_ROCK_WORKFLOW_CONFIG_DRAWER.md) | — | — |
| [WORK_QUEUE_UI_SIMPLIFY_PLAN](../plan/WORK_QUEUE_UI_SIMPLIFY_PLAN.md) | [REQ-0277 工作队列 UI 简化](../requirement/REQ-0277_WORK_QUEUE_UI_SIMPLIFY.md) | [开发记录](../development/REQ-0277_DEVELOPMENT.md) | — |
| [WORK_QUEUE_UI_SIMPLIFY_PLAN](../plan/WORK_QUEUE_UI_SIMPLIFY_PLAN.md) | [REQ-0278 工作队列负责人筛选](../requirement/REQ-0278_WORK_QUEUE_ASSIGNEE_FILTER.md) | [开发记录](../development/REQ-0278_DEVELOPMENT.md) | — |
| [WORK_QUEUE_UI_SIMPLIFY_PLAN](../plan/WORK_QUEUE_UI_SIMPLIFY_PLAN.md) | [REQ-0280 工作队列详情页优化](../requirement/REQ-0280_WORK_QUEUE_DETAIL_PAGE_POLISH.md) | [开发记录](../development/REQ-0280_DEVELOPMENT.md) | — |
| [WORK_QUEUE_UI_SIMPLIFY_PLAN](../plan/WORK_QUEUE_UI_SIMPLIFY_PLAN.md) | [REQ-0281 工作队列备注/描述默认折叠](../requirement/REQ-0281_WORK_QUEUE_COLLAPSE_NOTES_DESC.md) | [开发记录](../development/REQ-0281_DEVELOPMENT.md) | — |

## 1. 功能设计

### 1.1 目标

- 承载多 agent 协作的「义务传递」：需求（待规划）+ 任务（可执行）两种条目，一个队列。
- 需求经规划拆解为 1..N 个任务（父子关系）；完成 = 负责人接受（D-028），非 agent 自报完成。
- 领取(pull)为主 + 人/HR 强制指派兜底 + 停滞超时重派（D-030）。

### 1.2 数据结构

| 概念 | 含义 |
|---|---|
| 需求 requirement | 待规划的工作项 |
| 任务 task | 规划后、清晰可执行的工作项 |
| 工作队列 work queue | 承载需求 + 任务的持久队列 |

关键字段：`type`（requirement/task）、`status`、`assignee`（负责人，人类员工）、`executorId`（执行者，task=agent Bot）、`parentId`（父子）、`history`（含 `source`/`actorType`/`actorId`/`note` 审计四要素与 `status` 操作后状态，`reason` 兼容）、`resolution`（done 子结果）、`skills`（关联 skill ID，供执行 Bot 拉取注入）。

### 1.3 状态机

- 需求与任务统一：`pending → in-progress → bot-completed → awaiting-review → done`（accept/reject 写 `resolution`；`continue` 打回 in-progress）
- `in-progress → bot-completed` 由执行 bot 经 `task.update(status=bot-completed, note=...)` 自报（note=任务完结证明，REQ-0256 移除 `run.complete` 自动流转）；`submit` 仅允许 `bot-completed → awaiting-review`
- `blocked` 旁路；`cancelled` 软删除终态

### 1.4 任务分发与验收

- 管理台在「编辑」（两步式，与创建一致）内指派执行 Bot（`assign`）；agent 侧「领取」（`claim`，需 roleTier）。
- 指派与 skill 选择绑定：选中执行 Bot 后，skill 列表仅展示该 agent 绑定的 skill；未选 Bot 展示全部 active skill。
- 验收（`awaiting-review`）：任务行仅展示「验收」按钮，弹窗内选择「通过 / 驳回 / 继续执行」，均可携带操作备注（写入 `history.reason`）。
- 执行 Bot 生命周期后端能力：`run`（换 Bot）/ `handoff`（交接）/ `block`（阻塞）；前端暂收敛为编辑内指派 + 验收弹窗。
- Rock 执行侧（外部 agent 接入）归 [CONNECTOR](CONNECTOR.md) 模块，本模块负责云端下发与状态流转。

## 2. 相关文档

- 规划：`docs/plan/TASK_MANAGEMENT_*`、`TASK_QUEUE_INTERACTION_EVENT_PLAN`
- 需求：`TASK_QUEUE_REQ-*`、`REQ-0017/REQ-0018`、`REQ-0056`
- 技术：[WORK_QUEUE.MD](../technical/WORK_QUEUE.MD) · [EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD](../technical/EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD)

## 3. 相关代码文件

- 后端：`app/backend/apps/agents/src/modules/work-queue/` · `app/backend/apps/agents/src/schemas/work-item.schema.ts`
- 前端：`app/frontend/src/pages/WorkQueue.tsx` · `app/frontend/src/pages/WorkItemDetailPage.tsx` · `app/frontend/src/services/workQueueService.ts`
