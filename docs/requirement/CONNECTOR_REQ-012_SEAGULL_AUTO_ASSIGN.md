# Requirement: CONNECTOR_REQ-012_SEAGULL_AUTO_ASSIGN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-012 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_ONBOARDING_BOT_MGMT_PLAN](../plan/ROCK_ONBOARDING_BOT_MGMT_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-15 |
| 最后更新 | 2026-11-15 |
| 分支 | seagull 后端（app/backend） |

## 2. 需求描述

### 2.1 背景

D-035：系统在 Seagull 新增员工时按默认配置生成专属助理 Bot 并绑定（不支持手动认领）；onboarding 状态标记在 Seagull（`employee.onboardingStatus`）。

### 2.2 目标

1. 新增员工时自动生成专属助理 Bot（默认配置：`human-exclusive-assistant` 角色 + codex/pi 工具清单模板）并绑定该员工。
2. `employee.onboardingStatus` 字段：`pending` → `in-progress` → `done`/`skipped`。
3. 员工添加 connector key 后返回「待引导」状态，供 Rock 触发 onboarding。

### 2.3 验收条件

- [ ] 新增员工后存在绑定的专属助理 Bot，且不走认领流程。
- [ ] `onboardingStatus` 初始 `pending`；加 key 后转 `in-progress`；onboarding 完成转 `done`/`skipped`。
- [ ] 相关后端单测通过。

## 3. 技术方案摘要

- 员工创建流程：插入「生成 + 绑定专属助理 Bot」步骤（默认配置可配置）。
- `employee` 模型新增 `onboardingStatus` 字段；connector key 注册/认领回调推进状态。
- 认领端点/查询：为 Rock 提供「该员工专属助理 + onboarding 状态」。

### 影响范围

- **Seagull 后端**：`app/backend/apps/agents/src/modules/connectors/`（员工创建 + key 流程）、employee 模型。
- **Rock 仓库**：无（消费 REQ-012 提供的状态）。
- **数据库**：employee 集合新增字段（或专用 onboarding 元数据）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-012_DEVELOPMENT.md) | 根后端侧 done（跨 app 触发待办） |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 专属助理 = `human-exclusive-assistant`（executor），继承 D-014/D-015。
