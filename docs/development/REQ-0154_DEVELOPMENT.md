# Development: REQ-0154_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0154_DEVELOPMENT |
| 关联 Requirement | [REQ-0154 Rock 项目管理页 + 项目本地目录自定义](../requirement/REQ-0154_ROCK_PROJECT_MANAGEMENT.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_PROJECT_MANAGEMENT_PLAN](../plan/ROCK_PROJECT_MANAGEMENT_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-d233fd23-14b0-45f9-ae17-f754c9b02e03 |
| 开发日期 | 2026-11-27 |
| 状态 | 已完成 |

## 2. 实现摘要

新增 Rock「项目管理」面板（`@rock/rock-project-manager`，UI 镜像 bot 管理：页头 + 刷新 + 搜索 + 卡片网格 + 右侧抽屉）。面板同步「用户参与的项目」（复用现有 `GET /v1/connectors/gateway/projects?employeeId=`），并为每个项目提供本地工作目录覆盖：默认 `<workspaceRoot>/projects/<slug|id>`，可 per-workbench 覆盖并重置。覆盖值由 `rock-workspace` 持久化到 `project-dirs.json`，且 `resolveProjectDir` / `resolveTaskPath` 优先使用覆盖目录，自动作用于 `rock-tasks` 任务会话 cwd 与归档路径。

## 3. 代码改动点

### Rock（`workspace/rock`）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-workspace/src/types.ts` | 新增 `ProjectDirOverrides`（`Record<string, string>`） |
| `packages/rock/rock-workspace/src/service.ts` | 内部 `dirs` 改为 `Map`；新增 `defaultProjectDir` / `projectDir` / `projectDirOverride` / `listProjectDirs` / `setProjectDir`；`resolveProjectDir` / `resolveTaskPath` 优先覆盖目录、回退默认；`syncProjects` 幂等不覆盖 |
| `packages/rock/rock-workspace/tests/workspace.spec.ts` | 新增覆盖/回退/持久化 4 条单测 |
| `packages/rock/rock-project-manager/`（新增包） | Host `RockProjectController`（Remote `rockProjects`：`listProjects` / `setProjectDir`）+ 纯函数 `projectsFrom` / `buildProjectRow(s)` + Client 面板（`ProjectsSection` / `ProjectsPanelIcon` / `locales` / `filterProjects` / `projectDirLabel` / CSS） |
| `packages/rock/rock-project-manager/tests/` | `projects.spec.ts`（5 例）+ `filter.client.spec.ts`（5 例，含 `projectDirLabel`） |
| `packages/bundle/rock-app/cordis.patch.yml` | 新增 `rock-project-manager` 行 + `projectsUrl` / `employeeId` 配置 |
| `packages/bundle/rock-app/package.json` | 新增 `@rock/rock-project-manager` 依赖 |
| `tsconfig.host.json` / `tsconfig.client.json` | 注册新包 host/client 编译面 |
| `tsconfig.base.json` | 补 `@rock/rock-project-manager` paths 映射（source-launch 解析必需，缺失会导致菜单不出现） |
| `pnpm-lock.yaml` | 补新包依赖图（profile 解析必需） |
| `packages/rock/rock-workspace/README.md` | 补充目录覆盖能力说明 |

### 后端 / 数据库 / API

无改动（复用 `GET /v1/connectors/gateway/projects`）。

## 4. 验证结果

- [x] 单元测试通过：`rock-workspace`（11）+ `rock-project-manager`（10）+ `rock-app`（3）= 24 例
- [x] Lint 通过：`rock-project-manager` + `rock-workspace` 0 warning / 0 error
- [x] TypeCheck 通过：`rock-project-manager`（host/client）、`rock-workspace`、`rock-app`
- [x] Typert 产物已生成（`lib/typert.remote-client.*` / `lib/typert.host.*`）
- 验证说明：未做端到端 boot 验证（需宿主机启动 Rock 工作台），面板注册与 Remote 契约经 typecheck + 单测覆盖。

## 5. 踩坑记录

- `z.number().int()` 在 schemastery 中不存在（number schema 只有 `step` / `min` / `max`），改用 `z.number().min(1)`。
- `RemoteError` 的错误码需在 `RemoteErrorDetailsMap`（`@deepseek-ai/dsh-typert-protocol`）中声明，否则类型不通过；新增 `rockProjects/unknown` / `rockProjects/invalid`。
- `@Remote` 方法若纯同步委托（无 `await`）不应标 `async`，否则触发 `require-await`；客户端侧仍按 `Promise<RemoteResult<T>>` 消费。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 7. 后续优化与修复迭代

首版提交后追加的三轮改动（均已在 Rock 仓库提交）：

| 提交 | 内容 |
|------|------|
| `60d1faee04` | 修复「项目管理菜单不出现」：补 `tsconfig.base.json` 的 `@rock/rock-project-manager` paths 映射 + `pnpm-lock.yaml` 依赖图（source-launch 解析必需） |
| `2a416543b5` | UI 优化：① 菜单栏「项目管理」→「项目」；② 卡片目录路径——自定义目录显示绝对路径、默认目录显示相对路径（`projects/<slug|id>`，新增 `projectDirLabel`）；③ 「设置目录」按钮改为品牌蓝填充（`.dirSetButton`，替换白色 primary） |
| `3944655b7e` | UI 优化：去掉卡片「Slug：」前缀，只显示裸 slug 值，并移除 `slug.label` 文案键 |

### 本轮 UI 优化影响文件

| 文件 | 改动 |
|------|------|
| `packages/rock/rock-project-manager/src/client/locales.ts` | `nav` 中文改「项目」；移除 `slug.label`（en/zh） |
| `packages/rock/rock-project-manager/src/client/filter.ts` | 新增 `projectDirLabel`（自定义→绝对路径、默认→`projects/<slug|id>`） |
| `packages/rock/rock-project-manager/src/client/ProjectsSection.tsx` | 卡片目录展示改走 `projectDirLabel`；「设置目录」按钮加 `dirSetButton` 类；slug 去掉前缀 |
| `packages/rock/rock-project-manager/src/client/rock-project-manager.module.css` | 新增 `.dirSetButton`（品牌蓝填充 + hover） |
| `packages/rock/rock-project-manager/tests/filter.client.spec.ts` | 新增 `projectDirLabel` 两态单测 |
