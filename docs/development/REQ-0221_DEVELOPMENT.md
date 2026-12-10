# Development: REQ-0221_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0221_DEVELOPMENT |
| 关联 Requirement | [REQ-0221](../requirement/REQ-0221_ROCK_KEY_DISPLAY_LAST4.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [CONNECTOR_KEY_UX_OPTIMIZATION_PLAN](../plan/CONNECTOR_KEY_UX_OPTIMIZATION_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-12-11 |
| 状态 | 已完成 |

## 2. 实现摘要

把 Rock 设置-连接器编辑页的 key 展示由「前 8 位 + `***`」改为 `sk-connector-{后四位}`：`maskKey` 返回 `sk-connector-` 前缀 + 本地持久化明文 key 的后四位，`ConnectorSection.tsx` 展示随 `maskKey` 自动生效。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| — | 无 |

### 前端（Rock 独立仓库 `workspace/rock`）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-onboarding/src/service.ts` | 新增 `CONNECTOR_PREFIX = 'sk-connector-'`；`maskKey` 由 `${key.slice(0,8)}***` 改为 `${CONNECTOR_PREFIX}${key.trim().slice(-4)}` |
| `packages/rock/rock-onboarding/src/types.ts` | `maskedKey` 注释示例 `sk-connector-***` → `sk-connector-cd34` |
| `packages/rock/rock-onboarding/tests/rock-onboarding.spec.ts` | `maskedKey` 断言 `sk-conne***` → `sk-connector-c123` |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 无 |

## 4. 验证结果

- [x] 单元测试通过（`pnpm exec vitest run packages/rock/rock-onboarding/tests/rock-onboarding.spec.ts`：3/3 passed）
- [x] TypeCheck 通过（`pnpm build:check`：2 passed, 0 failed）
- [x] 功能验证通过（设置-连接器页 `{view.maskedKey}` 随 `maskKey` 生效）
- 验证说明：rock 仓库 commit `cf7eb6b23f`（分支 `PLAN-0291/feat/rock-connector-key-last4`，已 fast-forward 合并回 rock `main`）。全量 `pnpm test` 中 51 files / 236 tests 失败均为沙箱环境问题（`spawn EPERM`、`sandbox-exec` 拒绝），与本次改动无关。

## 5. 踩坑记录

无。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
