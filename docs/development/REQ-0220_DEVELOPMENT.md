# Development: REQ-0220_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0220_DEVELOPMENT |
| 关联 Requirement | [REQ-0220](../requirement/REQ-0220_KEY_DISPLAY_LAST4.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [CONNECTOR_KEY_UX_OPTIMIZATION_PLAN](../plan/CONNECTOR_KEY_UX_OPTIMIZATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-12-10 |
| 状态 | 已完成 |

## 2. 实现摘要

把 Seagull 端 Project Key / Connector Key 的 `keyPrefix` 展示统一为 `sk-{category}-{后四位}`：Connector Key 由「前缀 + 前 8 位」改为「前缀 + 后 4 位」，Project Key 由「前 16 位 + …」改为「`sk-proj-` + 后 4 位」，PersonalCenter 列表去掉末尾省略号。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/connectors/connector-client/connector-client.service.ts` | `buildKeyPrefix` 由 `${CONNECTOR_CLIENT_KEY_PREFIX}${body.slice(0, 8)}` 改为 `${CONNECTOR_CLIENT_KEY_PREFIX}${body.slice(-4)}` |
| `app/backend/src/modules/projects/projects.service.ts` | `generateApiKey` 的 `keyPrefix` 由 `rawKey.slice(0, 16) + '...'` 改为 `` `sk-proj-${rawKey.slice(-4)}` `` |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/pages/PersonalCenter.tsx` | 列表行去掉 `{client.keyPrefix}…` 末尾省略号，改为 `{client.keyPrefix}` |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 无 Schema 变更（`keyPrefix` 为既有字段，仅新写入值变化） |

## 4. 验证结果

- [x] 单元测试通过（`npx jest connector-client`：1 suite / 7 tests 全绿，keyPrefix 断言 `/^sk-connector-/` 兼容）
- [x] TypeCheck 通过（`npx tsc --noEmit -p tsconfig.json`：本次两文件 0 error）
- [x] 前端 build 通过（`npm run build`，无类型错误）
- 验证说明：改动提交于 commit `f2e8d47d`，验证记录见任务回执 `4a97d6bb`。

## 5. 踩坑记录

存量 key 明文不落库（仅存 `keyHash` + `keyPrefix`），后四位无法回填，新格式仅对改动后新建的 key 生效；默认接受「向前生效」，无需迁移脚本。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
