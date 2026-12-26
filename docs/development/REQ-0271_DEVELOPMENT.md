# Development: REQ-0271_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0271_DEVELOPMENT |
| 关联 Requirement | [REQ-0271](../requirement/REQ-0271_DRAWER_WIDTH_UNIFICATION.md) |
| 所属 Feature | 前端 UI 一致性（跨模块） |
| 所属 Plan | [DRAWER_WIDTH_UNIFICATION_PLAN](../plan/DRAWER_WIDTH_UNIFICATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d4db78261ffeehs827HrOYkiBe |
| 开发日期 | 2026-12-26 |
| 状态 | 已完成 |

## 2. 实现摘要

统一 `app/frontend` 抽屉宽度为三档（窄 1/3、中 1/2、宽 2/3）：

- `Sheet` 新增 `size?: 'narrow' | 'medium' | 'wide'` 预设（默认 `medium`），映射 `max-w-[33.333vw]` / `max-w-[50vw]` / `max-w-[66.667vw]`，移除 `width` 属性。
- 全量 `Sheet` 调用点改用 `size`，按「窄=轻量确认、中=常规表单、宽=详情/复杂内容」分配；WorkQueue「编辑任务/需求」抽屉为 `medium`（1/2）。
- 4 个自定义内联抽屉（Memos / MessageCenter / Scheduler / Skills）迁移为 `Sheet size="wide"`，保留各自副标题、复制、编辑/触发/启停/删除与 Tab 切换逻辑。
- `SessionDrawer` / `DecisionTracebackDrawer` 保持自定义实现，仅对齐宽度到 2/3。

## 3. 代码改动点

### 后端

无。

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/components/ui/Sheet.tsx` | 新增 `SheetSize` 类型与 `size` 预设（narrow/medium/wide → 33.333vw/50vw/66.667vw，默认 medium）；移除 `width` 属性 |
| `app/frontend/src/pages/WorkQueue.tsx` | 5 处 Sheet：详情 `wide`、编辑 `medium`、新建 `medium`、验收 `narrow`、确认 `narrow` |
| `app/frontend/src/pages/EmployeeManagement.tsx` | 重置密码/部门/岗位 `narrow`，邀请 `medium` |
| `app/frontend/src/pages/Providers.tsx` | 编辑渠道 `medium` |
| `app/frontend/src/pages/Tools.tsx` | 工具操作 `wide` |
| `app/frontend/src/components/mcp/McpTab.tsx` | 新建/编辑 MCP Server `medium`，工具预览 `wide` |
| `app/frontend/src/pages/Models.tsx` | 外部白名单 `narrow` |
| `app/frontend/src/pages/AgentDetail.tsx` | 岗位交接 `medium` |
| `app/frontend/src/components/agents/EditAgentModal.tsx` | 编辑 Agent `wide` |
| `app/frontend/src/pages/RockManagement.tsx` | Rock 详情 `medium` |
| `app/frontend/src/pages/Memos.tsx` | 内联抽屉迁移为 `<Sheet size="wide">`，保留副标题、Agent 选择、聚合状态、测试对话与实时备忘录监测 |
| `app/frontend/src/pages/MessageCenter.tsx` | 内联抽屉迁移为 `<Sheet size="wide">`，保留 `messageId` 副标题与「复制」按钮逻辑 |
| `app/frontend/src/pages/Scheduler.tsx` | 内联抽屉迁移为 `<Sheet size="wide">`，保留 `scheduleSummary`、编辑/手动触发/启停/删除操作与投递历史 |
| `app/frontend/src/pages/Skills.tsx` | `SkillDetailDrawer` 迁移为 `<Sheet size="wide">`，保留「编辑 / Agent 绑定」Tab 与保存/生命周期逻辑（Esc/焦点交由 Sheet Dialog 处理） |
| `app/frontend/src/components/agent-detail/SessionDrawer.tsx` | 宽度对齐 `w-[66.667vw]` |
| `app/frontend/src/components/agent-detail/DecisionTracebackDrawer.tsx` | 宽度对齐 `lg:w-[66.667vw]` |

### 数据库 / Schema

无。

## 4. 验证结果

- [ ] 单元测试通过（前端无单测）
- [x] Lint / TypeCheck 通过
- [x] 功能验证通过（构建 + 静态检查）
- 验证说明：
  - `cd app/frontend && npm run build`（`tsc && vite build`）通过。
  - 全局检索确认所有 `<Sheet>` 调用点已使用 `size`，无 `width=` 残留；未迁移的非抽屉 Modal 不受影响。
  - 4 个内联抽屉迁移对照 diff 核对：Memos 内容区、MessageCenter 复制按钮、Scheduler 操作与历史、Skills Tab 及保存逻辑均保留。

## 5. 踩坑记录

- Worktree 无独立 `node_modules`，通过软链主工作目录 `app/frontend/node_modules`（已被 `.gitignore` 忽略）执行构建验证。
- Skills 迁移到 Sheet 后，Esc 关闭与打开聚焦由 HeadlessUI `Dialog` 接管，移除原自定义 `keydown` 监听与 `closeButtonRef` 聚焦逻辑。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
