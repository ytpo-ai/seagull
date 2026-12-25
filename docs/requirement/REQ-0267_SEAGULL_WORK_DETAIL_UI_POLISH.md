# Requirement: REQ-0267_SEAGULL_WORK_DETAIL_UI_POLISH

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0267 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_DETAIL_PAGE_OPTIMIZATION](../plan/WORK_DETAIL_PAGE_OPTIMIZATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-58e3b30d-6211-4e34-b27d-91f7466e7d4f |
| 状态 | done |
| 创建日期 | 2026-12-25 |
| 最后更新 | 2026-12-25 |

## 2. 需求描述

### 2.1 背景

PLAN-0307 交付 Seagull 工作详情页（右侧抽屉 1/2 宽 + 基础信息/状态跟踪双 tab + 执行会话关联）后，用户复核发现 4 处细节需优化：

- 待验收任务详情内仍有「验收通过」「继续」按钮，与列表行「验收」入口重复。
- 状态跟踪表把「备注」作为独立列，长备注挤占宽度。
- 任务完成备注只在状态跟踪中出现，基础信息 tab 不便直接查看。
- 状态跟踪记录了 `from`/`to`，但用户只需要操作与操作后状态。

### 2.2 目标

1. 待验收（`awaiting-review`）任务详情去掉「验收通过」「继续」按钮；验收仍从列表行「验收」入口打开 `ReviewModal`（通过/驳回/继续执行）。
2. 状态跟踪 tab 去掉「备注」列，备注（`note || reason`）显示在对应操作行下方（整行宽度）；无备注不渲染空行。
3. 任务完成备注（最近一条 `bot-completed` 且非空 `note`，即任务完结证明）显示在基础信息 tab 的「执行会话」区块上方。
4. 状态跟踪不再记录和展示 history 的 `from`/`to`，只记录/展示操作（及操作后状态、时间、备注）。

### 2.3 不在范围

- 不改验收弹窗 `ReviewModal` 的通过/驳回/继续执行能力；不改列表行「验收」入口。
- 不改状态机、执行会话接口与跳转。
- 不做存量 history 数据迁移（旧数据 from/to 忽略即可）。

### 2.4 验收条件

- [x] 待验收任务详情不再出现「验收通过」「继续」按钮；列表「验收」入口与 `ReviewModal` 正常。
- [x] 状态跟踪表头为「人/bot 操作｜操作后状态｜时间」，无「备注」列；备注以整行子行显示在操作行下方，无备注不显示空行。
- [x] 状态跟踪与 actor 展示不再依赖 from/to；后端 history 不再写入 from/to；网关 `toTaskDto` 不再透出 from/to。
- [x] 基础信息 tab 在「执行会话」上方显示「完成备注」（存在最近一条 `bot-completed` 非空 note 时）。
- [x] 后端相关 spec、前端 tsc/build 通过。

## 3. 技术方案摘要

见 [WORK_DETAIL_PAGE_OPTIMIZATION_PLAN §10.3.1](../plan/WORK_DETAIL_PAGE_OPTIMIZATION_PLAN.md)。

### 影响范围

- **后端**：`app/backend/apps/agents/src/schemas/work-item.schema.ts`、`app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts`、`app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts`、相关 spec。
- **前端**：`app/frontend/src/pages/WorkQueue.tsx`、`app/frontend/src/services/workQueueService.ts`。
- **数据库**：`work_items.history` 不再写入 `from`/`to`（无迁移）。
- **API**：`GET /work-queue`、`GET /work-queue/:id`、`toTaskDto` 的 history 不再含 `from`/`to`。
- **文档**：`docs/product/ui/WORK_QUEUE.md` §6。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0267_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 完成备注口径 = history 中最近一条 `action === 'bot-completed'` 且 `note` 非空的记录；与 MCP `task.get` 的 `completionNote` 一致。
- 旧 history 的 from/to 仅存在于历史文档，schema 移除后读取忽略。
- enhance 复用分支 `PLAN-0307/feat/work-detail-page-optimization`（已自 main 重建）。
