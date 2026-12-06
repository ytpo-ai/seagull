# Requirement: REQ-0107

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0107 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（工作队列） |
| 所属 Plan | [ROCK_WORK_QUEUE_UI_REPLICA_PLAN](../plan/ROCK_WORK_QUEUE_UI_REPLICA_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-review |
| 创建日期 | 2026-11-21 |

## 2. 需求描述

按 Seagull 工作队列页（`/work-queue`，列表 / 看板双视图）的 UI 形态，将相同界面复刻到 Rock 员工工作台「工作队列」面板（`rock-tasks` 客户端），保留 Rock 员工侧操作（执行 / 提交 / 继续 / 工作记录）与 Rock 设计系统约束：

1. **页面骨架 + 视图切换**：标题区 + `SegmentedTabs`（看板｜列表，默认看板）+ 工具条（搜索 / 类型筛选 / 项目筛选 / 列显隐(仅看板) / 刷新）。
2. **看板卡片三段重构**：header（类型 / 优先级 / blocked / resolution 徽标 + 截止倒计时）、内容区（标题→项目→负责人→执行 Bot→技能名）、footer（创建时间 + 记录/执行/提交/继续）；倒计时已过期红字、<1h 黄字，blocked/due<1h 红边框（`--dsw-*` token）。
3. **看板列折叠**：列头 chevron 折叠、空列默认折叠、折叠只收卡片区保留列头、列宽缩半；保留列显隐。
4. **列表视图**：`AnimatedRows` + `DisclosureRow` 行列表，行展示 类型/标题/状态/项目/负责人·执行 Bot/优先级/截止倒计时/操作，展开显示技能+描述；复用搜索，客户端筛选/排序/分页。
5. **详情抽屉**：`Modal` 内信息（字段 + 技能 + 描述）+ 工作记录（复用现有 `listWorkRecords`）；点标题 / 详情打开。

## 3. 验收条件

- [ ] 面板顶部为「看板｜列表」双视图切换，默认看板；工具条含搜索/类型/项目/列显隐/刷新。
- [ ] 看板卡片按 header/内容/footer 三段展示，倒计时随 `dueAt` 显示（已过期红、<1h 黄），blocked/due<1h 红边框。
- [ ] 看板列可折叠，空列默认折叠，折叠只收卡片区保留列头、列宽缩半；列显隐可用。
- [ ] 列表为 Rock 行列表（`AnimatedRows`+`DisclosureRow`），行可展开技能/描述，搜索/筛选/排序/分页可用。
- [ ] 详情抽屉展示信息 + 工作记录，点标题可打开。
- [ ] 操作保留 Rock 员工侧 run/submit/continue/records，无 Seagull 管理 CRUD。
- [ ] 文案 locale 双语（en/zh 字典），无硬编码。
- [ ] rock-tasks typecheck / vitest / oxlint / build 通过。

## 4. 影响范围

| 层次 | 模块 |
|------|------|
| Rock 客户端 | `workspace/rock/packages/rock/rock-tasks/src/client/TasksSection.tsx` |
| Rock 文案 | `.../client/locales.ts` |
| Rock 状态 | `.../client/status.ts` |
| Rock 样式 | `.../client/rock-tasks.module.css` |
| Rock 组件 | 复用 `@deepseek-ai/dsh-client-ui-primitives` + `--dsw-*` token |
| Seagull gateway | `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts`（`toTaskDto` 技能 id → `{id,name}`） |
| Seagull work-queue | `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts`（`resolveSkillNames`） |

## 5. Fix 记录

（暂无）
