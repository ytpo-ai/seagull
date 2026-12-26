# Development: REQ-0268_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0268_DEVELOPMENT |
| 关联 Requirement | [REQ-0268](../requirement/REQ-0268_ROCK_WORK_DETAIL_UI_POLISH.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_DETAIL_PAGE_OPTIMIZATION_PLAN](../plan/WORK_DETAIL_PAGE_OPTIMIZATION_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | opencode |
| Agent Session | ses_d5353aa3effeDyhM3P2PjNiFlc |
| 开发日期 | 2026-12-25 |
| 状态 | 已完成 |

## 2. 实现摘要

落地 PLAN-0307 §10 / REQ-0268 的 Rock 任务详情对齐：

- **右侧抽屉**：详情从居中 `Modal` 改为 headless `Modal` + 右侧固定定位（复用 `BotDetailDrawer` 模式），宽 `min(50vw, 100vw)`、全高、顶部对齐 `--dsh-frame-chrome-top`，内容区可滚动；自定义 header 展示编号/标题 + 关闭按钮，下方为「基础信息 / 状态跟踪」双 tab。
- **基础信息对齐 Seagull**：顶部徽标（类型/状态/阻塞/验收结果）→ 字段网格（ID/编号/负责人/执行Bot/项目/优先级/标签/截止(有值显示)/阻塞原因(阻塞时显示)）→ 标题 → 描述 → 技能 → 完成备注；移除 Rock 独有的「创建时间」字段；不补执行会话区块。
- **完成备注**：取 history 中最近一条 `action === 'bot-completed'` 且非空 `note` 的记录（口径同 Seagull / MCP `task.get` 的 `completionNote`），显示在基础信息 tab 尾部。
- **状态跟踪**：去掉备注列与 from/to 渲染，3 列「操作｜操作后状态｜时间」；备注 `note` 以网格整行子行显示在操作行下方，无备注不渲染；操作后状态优先用 `history.status`，旧数据缺 `status` 时按 `action` 推断（不再依赖 `to`）。
- **去 from/to**：`TaskHistoryEntry` 删除 `from`/`to`；`parseTaskHistory` 只要求 `action`/`at` 为字符串，忽略旧数据中的 `from`/`to`（新旧网关数据均可解析）。

## 3. 代码改动点

### 前端（Rock）

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-tasks/src/types.ts` | `TaskHistoryEntry` 删除 `from`/`to` |
| `rock/packages/rock/rock-tasks/src/tasks.ts` | `parseTaskHistory` 合法条目判定改为 `action`/`at` 字符串，忽略 `from`/`to` |
| `rock/packages/rock/rock-tasks/src/client/TasksSection.tsx` | 详情 Modal → 右侧抽屉（headless + 自定义 header + 关闭按钮）；基础信息分区对齐 Seagull 并移除创建时间；新增完成备注；状态跟踪 3 列 + 备注行下；`historyStatusAfter` 改为 `status` + action 推断 |
| `rock/packages/rock/rock-tasks/src/client/locales.ts` | 新增 `detail.close`、`detail.completionNote`，移除不再使用的 `detail.description`；复用 `detail.tracking.note` 作为行下备注标签 |
| `rock/packages/rock/rock-tasks/src/client/rock-tasks.module.css` | 新增右侧抽屉壳/header/tabs/body 样式；字段网格改 2 列卡片分区；完成备注样式；状态跟踪 3 列网格 + 行下备注样式 |

### 测试

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-tasks/tests/rock-tasks.spec.ts` | history 解析期望去掉 `from`/`to`；覆盖无 `from`/`to` 新条目、带 `from`/`to` 旧条目兼容、缺 `action`/`at` 被丢弃 |

### 文档

| 文件 | 改动说明 |
|------|----------|
| `docs/product/ui/ROCK_TASK_PANEL.md` | 新增 §5.1 任务详情抽屉段 |
| `docs/requirement/REQ-0268_ROCK_WORK_DETAIL_UI_POLISH.md` | 状态 → done，补开发记录链接与验收勾选 |
| `docs/plan/WORK_DETAIL_PAGE_OPTIMIZATION_PLAN.md` | §10.2 步骤勾选，§10.4 REQ-0268 状态 → done |
| `docs/feature/WORK_QUEUE.md` | 追溯表补 REQ-0268 开发记录链接 |
| `docs/dailylog/day/2026-12-25.md` | 追加本次开发日志 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 无（依赖 REQ-0267 网关 DTO 已停止透出 from/to；旧数据 from/to 读取忽略） |

## 4. 验证结果

- [x] 单元测试通过
- [x] Lint / TypeCheck 通过
- [x] 功能验证通过
- 验证说明：
  - `pnpm vitest run packages/rock/rock-tasks/tests/`：5 文件 / 46 用例全绿（含 `rock-tasks.spec.ts` 15 用例）。
  - `pnpm run verify-client-ui-i18n`：1394 个 Client UI 源文件通过。
  - `pnpm exec tsc -b packages/rock/rock-tasks/tsconfig.json packages/rock/rock-tasks/tsconfig.client.json`：通过。
  - `run-oxlint` 对 `rock-tasks` 仅报既有无关文件问题，本次改动文件无新增告警。

## 5. 踩坑记录

- `noUncheckedIndexedAccess` 下逆序下标访问 `history[index]` 被推断为可能 undefined，改为 `[...history].reverse()` 遍历。
- 原 `historyStatusAfter` 在缺 `status` 时回退 `to`；去 from/to 后改为按 `action` 推断，与 Seagull 的 `historyStatusOf` 口径一致。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
