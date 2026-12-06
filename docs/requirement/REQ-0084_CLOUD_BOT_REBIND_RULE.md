# Requirement: REQ-0084_CLOUD_BOT_REBIND_RULE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0084 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_BOT_CARD_INFO_AND_INTERACTION_PLAN](../plan/ROCK_BOT_CARD_INFO_AND_INTERACTION_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-11-19 |
| 最后更新 | 2026-11-19 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

`listBotsUnified()` 映射 claimed/assistants 时未传 `canRebind`，`unify.cloudRow` 默认 `false`，导致云端 bot 的重绑按钮一律禁用，与产品规则冲突（产品确认：claimed 可重绑执行器、assistant 不可重绑）。

### 2.2 目标

按确认规则接上 `canRebind`：claimed=true（可重绑执行器）、assistant=false（不可重绑）。

### 2.3 验收条件

- [ ] claimed 卡片重绑按钮可用（无活跃任务时）。
- [ ] assistant 卡片重绑按钮禁用。
- [ ] 活跃任务锁仍生效（`active` 时禁用重绑）。
- [ ] `unify.spec.ts` 覆盖 claimed=true / assistant=false 两态。

## 3. 技术方案摘要

- `index.listBotsUnified()`：claimed 映射显式传 `canRebind: true`；assistant 映射传 `canRebind: false`（或省略，沿用 `cloudRow` 默认 `false`）。
- `unify.ts`：`cloudRow` 保持 `canRebind: ref.canRebind ?? false`，语义由调用方显式提供。

### 影响范围

- **Rock 仓库**：`rock-bot-manager`（`index.ts` / `unify.ts` / `tests/unify.spec.ts`）。
- **Seagull 后端**：无。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0084_DEVELOPMENT.md) | done |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 与 REQ-0032 原 D-036「专属助理 onboarding 后可重绑」的差异：本次按产品最新确认改为 assistant 不可重绑，若后续要恢复再放开。
