# 开发记录：REQ-0084_CLOUD_BOT_REBIND_RULE

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0084_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

云端 bot 重绑执行器规则：claimed 可重绑（`canRebind=true`）、assistant 不可重绑（`canRebind=false`）。

## 2. 代码改动点（Rock 仓库）

| 文件 | 改动 |
|---|---|
| `rock-bot-manager/src/index.ts` | `listBotsUnified` claimed 映射 `canRebind: true`、assistant 映射 `canRebind: false` |
| `rock-bot-manager/tests/unify.spec.ts` | 覆盖 claimed/assistant 两态 |

## 3. 验证

- `vitest` 19/19；`pnpm run typecheck` PASS。

## 4. 待办 / 限制

- 与 REQ-0032 原 D-036「assistant onboarding 后可重绑」的差异：按产品最新确认改为不可重绑。
