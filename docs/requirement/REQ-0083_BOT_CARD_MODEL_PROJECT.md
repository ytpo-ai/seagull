# Requirement: REQ-0083_BOT_CARD_MODEL_PROJECT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0083 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_BOT_CARD_INFO_AND_INTERACTION_PLAN](../plan/ROCK_BOT_CARD_INFO_AND_INTERACTION_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-11-19 |
| 最后更新 | 2026-11-19 |
| 分支 | rock/connector-client（Rock 仓库）+ app/backend（Seagull） |

## 2. 需求描述

### 2.1 背景

统一 bot 面板卡片当前：本地 bot 显示 `provider / model`；云端认领/专属助理 bot 的 `BotRow.llm` 未投影（`unify.cloudRow` 不设 `llm`），卡片显示「云端管理」占位。同时卡片完全没有「所属项目」字段（`BotRow` 无 project 字段）。

### 2.2 目标

1. 云端 bot 显示真实「模型」（provider / model），不再显示「云端管理」。
2. 卡片显示「所属项目」（无项目 → 「全局」）。

### 2.3 验收条件

- [ ] Seagull `GET /v1/connectors/claims` 的 `claims` / `assistants` 下发 `model`（provider/model/name）与 `projectId`。
- [ ] Rock `BotRow` 携带 `llm`（云端）与 `projectId` / `projectName`。
- [ ] 卡片：云端 bot 显示 `provider / model`；本地 bot 无回归。
- [ ] 卡片：有项目显示项目名，无项目显示「全局」。
- [ ] 相关单测/组件测试更新；Seagull + Rock `build` 通过。

## 3. 技术方案摘要

- **Seagull（`seat-claim.service.ts`）**：`SeatClaimInfo` / `AssistantInfo` 增加 `model?: { provider?: string; model?: string; name?: string }` 与 `projectId?: string`；`enrichList` 与 `listAssistants` 从 `agent.model` / `agent.projectId` 透传。
- **Rock `seagull-identity`**：`SeatClaim` / `AssistantRef` 增加 `model` / `projectId`（透传契约）。
- **Rock `rock-bot-manager`**：`BotRow` 增加 `projectId?` / `projectName?`；`unify.cloudRow` 在 claim/assistant 携带 `model` 时组装 `llm`（provider + model，model 优先 `name`、回退 `model`）；`index.listBotsUnified` 透传 `model` / `projectId`。
- **项目名解析**：Seagull 只下发 `projectId`；Rock 侧新增 projects 数据源（复用 gateway `/projects` 或 `rock-workspace` 项目镜像）把 `projectId → name` 映射。
- **UI**：`llmLabel` 复用现有 `provider / model`；新增「所属项目」`Tag`（无 → 「全局」文案）。

### 影响范围

- **Seagull 后端**：`seat-claim.service.ts`、`seat-claim.controller.ts`（契约扩展，兼容旧字段）。
- **Rock 仓库**：`seagull-identity`、`rock-bot-manager`（types / unify / index / client / locales）。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0083_DEVELOPMENT.md) | done |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 兼容性：旧数据/旧契约无 `model` / `projectId` 时不得破坏现有渲染，缺省走「云端管理 / 全局」兜底。
- UI 规范：`workspace/rock/docs/rules/UI.md`。
