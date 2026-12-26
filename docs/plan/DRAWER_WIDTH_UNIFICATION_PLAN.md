# Plan: Drawer Width Unification

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0310 |
| 所属 Feature | 前端 UI 一致性（跨模块：AGENT_BOT / AGENT_TOOL / AGENT_MODEL_CHANNEL / WORK_QUEUE / MESSAGE_CENTER / AGENT_MEMO / AGENT_SKILL / FOUNDATION_EMPLOYEE / ROCK） |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-74c1441d-30cf-48d3-91f4-560dc31152be |
| 状态 | in-review |
| 优先级 | medium |
| 创建日期 | 2026-12-26 |

## 2. 背景

seagull 前端（`app/frontend`）目前有 23 处抽屉（Drawer）UI，宽度散乱：`max-w-md / lg / xl / 2xl / 3xl`、`max-w-[50vw]`、`w-[80%]`、`sm:w-[90vw] lg:w-[62vw]` 等混合使用，视觉与交互不统一。

统一抽屉宽度为三档：
- **窄**：页面宽度 1/3（约 33.33vw）
- **中**：页面宽度 1/2（50vw）
- **宽**：页面宽度 2/3（约 66.67vw）

其中 WorkQueue（工作任务）页的「编辑任务/需求」抽屉明确要求为 **中（1/2）**。

## 3. 目标

1. 公共抽屉组件 `Sheet` 提供 `size` 预设（`narrow / medium / wide`），替代散乱的 `width` 值。
2. 全部抽屉（含 4 个未使用 `Sheet` 的自定义内联抽屉）统一到三档宽度。
3. 不改变各抽屉的现有功能（头部操作按钮、Tab、表单等）。

## 4. 执行步骤

1. [x] 改造 `Sheet` 组件：新增 `size` 属性，映射三档宽度；移除/收敛 `width` 属性。
2. [x] 更新所有 `Sheet` 调用点：把 `width="max-w-*"` 改为 `size="narrow|medium|wide"`（按下方映射表）。
3. [x] 迁移 4 个自定义内联抽屉（Memos / MessageCenter / Scheduler / Skills）到 `Sheet`。
4. [x] 对齐 2 个 agent-detail 子抽屉（SessionDrawer / DecisionTracebackDrawer）宽度到 2/3。
5. [x] 自检 + 类型检查 + 构建通过。

## 5. 文件级实施指导

> development 在独立 session 执行，以下为逐文件改动点。三档宽度映射（写入 `Sheet.tsx`）：
> `narrow` → `max-w-[33.333vw]`；`medium` → `max-w-[50vw]`；`wide` → `max-w-[66.667vw]`（默认 `medium`）。

| 文件（修改） | 改动要点 | 关键接口契约 | 验收点 |
|---|---|---|---|
| `app/frontend/src/components/ui/Sheet.tsx` | 新增 `size?: 'narrow' \| 'medium' \| 'wide'`，默认 `medium`；`size` → 宽度类映射如上；删除 `width` 属性（或保留为兼容别名但调用点一律改用 `size`） | `SheetProps` 增加 `size`，移除 `width` | `size` 三档宽度正确，无 `width` 残留 |
| `app/frontend/src/pages/WorkQueue.tsx` | 5 处 Sheet：详情(约 L1165)→`wide`；编辑(约 L1508)→`medium`；新建(约 L1860)→`medium`；验收(约 L2336)→`narrow`；确认(约 L2408)→`narrow` | 编辑抽屉必须为 `medium`（用户明确） | 编辑抽屉宽度 = 1/2 |
| `app/frontend/src/pages/EmployeeManagement.tsx` | 4 处 Sheet：重置密码→`narrow`；部门表单→`narrow`；岗位表单→`narrow`；邀请表单→`medium` | — | 各宽度符合三档 |
| `app/frontend/src/pages/Providers.tsx` | `ProviderEditDrawer`（编辑渠道）→`medium` | — | 编辑渠道 = 1/2 |
| `app/frontend/src/pages/Tools.tsx` | `ToolActionDrawer`（工具操作）→`wide` | — | 工具操作 = 2/3 |
| `app/frontend/src/components/mcp/McpTab.tsx` | 新建/编辑 Sheet→`medium`；工具预览 `ServerToolsSheet`→`wide` | — | 两个 Sheet 宽度正确 |
| `app/frontend/src/pages/Models.tsx` | `ProviderWhitelistDrawer`（设置外部白名单）→`narrow` | — | 白名单 = 1/3 |
| `app/frontend/src/pages/AgentDetail.tsx` | 岗位交接 Sheet→`medium` | — | 岗位交接 = 1/2 |
| `app/frontend/src/components/agents/EditAgentModal.tsx` | 编辑 Agent 的 Sheet→`wide` | — | 编辑 Agent = 2/3 |
| `app/frontend/src/pages/RockManagement.tsx` | Rock 详情 Sheet→`medium` | — | Rock 详情 = 1/2 |
| `app/frontend/src/pages/Memos.tsx` | 将内联抽屉（`drawerOpen`，`absolute right-0 … sm:w-[90vw] lg:w-[62vw]`，约 L298）迁移为 `<Sheet size="wide" title="备忘录测试模块" open onClose>`；副标题与内容移入 children | 保留抽屉内「选择 Agent + 聚合状态 + 日志」全部内容 | 迁移后功能不变、宽度 2/3 |
| `app/frontend/src/pages/MessageCenter.tsx` | 将内联抽屉（`rawDrawerMessage`，`fixed inset-y-0 right-0 … max-w-2xl`，约 L824）迁移为 `<Sheet size="wide" title="原始消息 JSON" open onClose>`；`messageId` 副标题与「复制」按钮移入 children 顶部 | 保留复制逻辑 `handleCopyRawJson` | 迁移后复制可用、宽度 2/3 |
| `app/frontend/src/pages/Scheduler.tsx` | 将内联抽屉（`isDetailDrawerOpen`，`absolute right-0 … max-w-2xl`，约 L569）迁移为 `<Sheet size="wide" title={selectedScheduleName} open onClose>`；`scheduleSummary` 与「编辑/触发」等操作按钮移入 children 顶部 | 保留编辑/触发等操作 | 迁移后操作可用、宽度 2/3 |
| `app/frontend/src/pages/Skills.tsx` | 将 `SkillDetailDrawer`（`w-[80%]`，约 L1164）迁移为 `<Sheet size="wide" title="Skill 编辑" open onClose>`；「编辑 / Agent 绑定」Tab 栏移入 children 顶部 | 保留 Tab 切换与保存逻辑 | 迁移后 Tab 可用、宽度 2/3 |
| `app/frontend/src/components/agent-detail/SessionDrawer.tsx` | 已是 `w-2/3`（2/3），无需迁移；如需与预设统一可改为 `w-[66.667vw]`（可选） | 保留复杂头部（复制/刷新/全屏按钮） | 宽度 = 2/3 |
| `app/frontend/src/components/agent-detail/DecisionTracebackDrawer.tsx` | 不迁移（结构复杂）；宽度 `sm:w-[92vw] lg:w-[72vw]` → 对齐为 `lg:w-[66.667vw]`（2/3） | 保留 RoundNavigator + 三 Tab | 宽度 = 2/3 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0271 | 抽屉宽度三档统一（Sheet size 预设 + 全部抽屉对齐 + 4 个内联抽屉迁移） | [链接](../requirement/REQ-0271_DRAWER_WIDTH_UNIFICATION.md) | done |

## 7. 关键影响点

- **后端**：无
- **前端**：`Sheet` 组件 + 15 个使用方文件（见 §5）
- **数据库**：无
- **API**：无
- **文档**：本 plan + `docs/requirement/REQ-0271_*.md` + dailylog

## 8. 风险与依赖

- **迁移丢功能风险**：4 个内联抽屉头部含自定义按钮/副标题（复制、编辑、触发、Tab），迁移到 `Sheet` 时必须把非标题头部内容移入 `children` 顶部或 `footer`，禁止直接丢弃。
- **`width` 属性移除为破坏性变更**：需一次性更新所有 `Sheet` 调用点（grep `width=` 确认无遗漏），否则 `tsc` 报错。
- **SessionDrawer / DecisionTracebackDrawer 不迁移**：结构复杂（多按钮头部 / 左侧导航），仅对齐宽度，避免回归。

## 9. 备注

- 分支：`PLAN-0310/refactor/ui-drawer-width-unify`
- 验收以「类型检查 + 构建通过 + 肉眼抽查三档宽度 + 各抽屉功能无回归」为准。
