# Development: REQ-0159_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0159_DEVELOPMENT |
| 关联 Requirement | [REQ-0159 connector key 设置页可修改](../requirement/REQ-0159_ROCK_CONNECTOR_KEY_SETTINGS_EDIT.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_CLIENT_OPTIMIZATION_PLAN](../plan/ROCK_CLIENT_OPTIMIZATION_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-b52e7e16-41ab-47c6-8699-55458888d747 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

为 Rock 新增 connector key 的设置页修改入口。后端在 `ConnectorKeyService` 上新增 `getKeyView()`（返回 `baseUrl` + 掩码 key + `clientId`/`employeeId`，不回显原文），并在 `RockOnboardingController` 暴露为 `@Remote`；更换 key 复用既有 `addKey()`（`resolve` 校验 → 持久化 → `notifyIdentity()` 重同步）。前端新增 `ConnectorSection`，通过 `settings.section` 注册「连接器」分区：查看当前 key、更换 key（含二次确认）、无 key 时就地添加，中英文案走 typed locale 字典。

## 3. 代码改动点

### 后端（`workspace/rock`）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-onboarding/src/types.ts` | 新增 `ConnectorKeyView`（掩码视图，不含原始 key） |
| `packages/rock/rock-onboarding/src/service.ts` | 新增 `getKeyView()` 与模块级 `maskKey()`（前 8 字符 + `***`，短 key 返回 `***`） |
| `packages/rock/rock-onboarding/src/index.ts` | 新增 `@Remote getKeyView()` |
| `packages/rock/rock-onboarding/package.json` | 补 `@deepseek-ai/dsh-client-ui-settings` 依赖 + `dsh.client.inject` 条目 |
| `packages/rock/rock-onboarding/tsconfig.client.json` | 新增 `../../client/ui-settings/tsconfig.client.json` 引用（SlotMap 声明） |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-onboarding/src/client/ConnectorSection.tsx`（新增） | 连接器设置分区组件：查看/更换/添加 key，二次确认，in-place 错误 |
| `packages/rock/rock-onboarding/src/client/index.ts` | `import type {} from '@deepseek-ai/dsh-client-ui-settings/client'`；绑定 `t`；注册 `settings.section`（id `rock-connector`） |
| `packages/rock/rock-onboarding/src/client/locales.ts` | 新增 `settings.*` 中英文案键 |
| `packages/rock/rock-onboarding/src/client/rock-onboarding.module.css` | 新增 `.stack`/`.row`/`.value`/`.actions`/`.confirm` |

### 测试

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-onboarding/tests/rock-onboarding.spec.ts` | 新增 `getKeyView` 掩码（不回显原始 key）单测 |

### 数据库 / Schema

无改动（复用 `.rock/connector-key.json`）。

## 4. 验证结果

- [x] 单元测试通过：`rock-onboarding`（3）
- [x] TypeCheck 通过：`rock-onboarding`（host + client 面）
- [x] Typert Remote 已重新生成（含 `rockOnboarding/getKeyView`）
- 验证说明：设置分区注册与 Remote 契约经 typecheck + 单测覆盖，未做端到端 boot 验证（需宿主机启动 Rock 工作台）。

## 5. 踩坑记录

- `@Remote` 方法需先在 typert 生成后才能被客户端类型系统识别；改完后需跑 `scripts/generate-typert.ts` 重新生成 `lib/typert.remote-client.*`，否则 client 面 typecheck 报「方法不存在」。
- 新增 `settings.section` 需同时：`import type {} from '@deepseek-ai/dsh-client-ui-settings/client'`（拉取 SlotMap）+ `tsconfig.client.json` 引用 + `dsh.client.inject` + `package.json` devDependency，缺一会在不同阶段报错。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
