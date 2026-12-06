# Development: REQ-0188_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0188_DEVELOPMENT |
| 关联 Requirement | [REQ-0188](../requirement/REQ-0188_BOOTSTRAP_SETUP_WIZARD.md) |
| 所属 Feature | [system/bootstrap](../feature/BOOTSTRAP.md) |
| 所属 Plan | [SYSTEM_BOOTSTRAP_SEED_PLAN](../plan/SYSTEM_BOOTSTRAP_SEED_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-77959d4e-5c3e-48e2-b6c8-237ca62b5f50 |
| 开发日期 | 2026-11-29 |
| 状态 | 已完成 |

## 2. 实现摘要

新增前端 Setup 向导与启动门禁：`BootstrapGate` 在应用挂载时查询 `GET /api/bootstrap/status`，`uninitialized`/`migrating` 时进入向导、`ready` 才渲染正常路由；向导按「管理员 → 渠道（可跳过+默认模型）→ 模型库 → 团队模版」四步下发命令并轮询进度，完成后刷新进入系统。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/services/bootstrapService.ts` | `getStatus()` + `dispatch()` API 封装。 |
| `app/frontend/src/pages/Setup.tsx` | 四步向导（表单/命令下发/进度轮询/迁移提示）。 |
| `app/frontend/src/App.tsx` | 新增 `BootstrapGate` 包裹 `<Routes>`，导入 Setup/bootstrapService。 |

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/gateway/src/bootstrap.service.ts` | `getStatus` 扩展返回 `steps/defaultModelId/installedTeamTemplate`。 |
| `app/backend/scripts/bootstrap/bootstrap-steps.ts` | `roles-tools-bots.init` 完成后置 `status='ready'` + `seedManifestVersion`。 |

## 4. 验证结果

- [x] 前端类型检查通过（`tsc --noEmit`）
- [x] 后端编译通过（`nest build gateway`）
- [ ] 端到端向导流程（依赖本机 Mongo/Redis，未执行，留待联调）

## 5. 踩坑记录

- `dispatchAndWait` 的 `stepKey` 原为可选参数，`next.steps?.[stepKey]` 触发 TS `undefined cannot be used as index type`；改为必选参数并简化取值。
- 向导需要在「无 admin 的首次启动」时绕过登录守卫直接进入，故 `BootstrapGate` 放在 `<Routes>` 外层，先于 ProtectedRoute 判定。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
