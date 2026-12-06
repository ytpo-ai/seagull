# Development: REQ-0075_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0075 Rock onboarding 分步向导收尾](../requirement/REQ-0075_ROCK_ONBOARDING_WIZARD.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_ONBOARDING_WIZARD_PLAN](../plan/ROCK_ONBOARDING_WIZARD_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 开发日期 | 2026-11-17 |
| 状态 | 已完成 |

## 2. 实现摘要

补上 Rock onboarding 分步向导的两处 gap：key 提交 pending 禁用态（UI.md §4.2）+「设置全局 workspace」选择 step 2。`rock-onboarding` 由单 `AddKeyDialog` 重构为 `OnboardingWizard`（两步：key → workspace），key 成功后读 workspace 状态，未初始化则先选择目录再进入专属助理会话；`rock-workspace` 暴露 `defaultRoot()` 供预填。

## 3. 代码改动点

### rock（workspace/rock）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-onboarding/src/index.ts` | `addKey` 移除 `ensureWorkspace()`；新增 Remote `getWorkspaceRoot` / `getDefaultWorkspaceRoot` / `initializeWorkspace`；新增 `rockOnboarding/workspace` 错误码 |
| `packages/rock/rock-onboarding/src/client/OnboardingWizard.tsx` | 新增：两步向导（key 提交 pending 禁用 + workspace 选择）；删除旧 `AddKeyDialog.tsx` |
| `packages/rock/rock-onboarding/src/client/index.ts` | 注册 `OnboardingWizard`；inject 增 `pickDirectory`；移除旧 auto-open effect（并入向导） |
| `packages/rock/rock-onboarding/src/client/locales.ts` | 新增 workspace / pending / generic 文案（中英） |
| `packages/rock/rock-onboarding/src/client/rock-onboarding.module.css` | 新增 `.label` / `.pathRow` |
| `packages/rock/rock-workspace/src/service.ts` | 新增 `defaultRoot()`（展开 `~`）；`assertSegment` 去掉冗余 `String()` |
| `packages/rock/rock-workspace/tests/workspace.spec.ts` | 新增 `defaultRoot()` 单测（7 条） |

### 数据库 / Schema / API

| 变更 | 说明 |
|------|------|
| 无 | 纯 Rock 客户端/服务端改动 |

## 4. 验证结果

- [x] 单元测试通过（rock-onboarding 2/2 + rock-workspace 7/7）
- [x] TypeCheck 通过（rock-onboarding host + client、rock-workspace）
- [x] oxlint 0 错误
- [x] `pnpm --filter @rock/rock-onboarding bundle` 构建通过

## 5. 踩坑记录

- 新增 `@Remote` 方法后需 `tsx scripts/generate-typert.ts` 重新生成 remote 类型，否则 client 侧 `ctx.remote.rockOnboarding` 缺新方法导致 tsc 报错。
- oxlint `no-unnecessary-condition` 会把 `useRef` / 局部 `let` 的取消标志在首个 `if` 检查后窄化为常量，多次检查会误报「value is always falsy」；改用「只在需要处判断」或去掉多余守卫。
- 目录选择器 `uiWorkspace.pickDirectory()` 无原生 chooser 时会 reject，需降级为可编辑输入，不可阻断流程。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |
