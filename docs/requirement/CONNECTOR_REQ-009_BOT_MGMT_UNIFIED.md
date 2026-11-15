# Requirement: CONNECTOR_REQ-009_BOT_MGMT_UNIFIED

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-009 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_ONBOARDING_BOT_MGMT_PLAN](../plan/ROCK_ONBOARDING_BOT_MGMT_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | done |
| 创建日期 | 2026-11-15 |
| 最后更新 | 2026-11-15 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

当前 `rock-bot-manager` 面板只展示本地自定义 bot（`BotDefinition`，落 `.rock/bots.json`），云端认领 bot 由 `seagull-identity` 直接渲染、无管理 UI，专属助理（D-035）也未进入面板。按 D-036 升级为三来源统一清单 + 权限矩阵。

### 2.2 目标

1. 三来源统一清单：云端认领 / 本地自定义 / 专属助理，以「来源」列区分。
2. 权限矩阵（D-036）：云端认领 bot 可改绑定、不可删/不可改字段；专属助理可改绑定（onboarding 后）、不可删/不可改字段；本地 bot 全权。
3. 绑定单选；工具清单列「全部支持类型 + 已安装/未安装标注」，未安装可提示或跳 onboarding。
4. 锁定：有活跃任务时锁「绑定 + 删除」（LLM 字段不锁）。
5. 套用 `workspace/rock/docs/rules/UI.md`：复用 `ui-primitives`（`AnimatedRows`/`Tag`/`StateDot`/`Menu`/`Modal`/`Toast`）+ `--dsw-*` token，禁裸 `<table>/<select>/<input>/<button>`。

### 2.3 验收条件

- [ ] 面板展示三来源 bot，来源列可区分。
- [ ] 云端认领/专属助理行：删除按钮禁用；LLM/字段不可编辑；绑定可选。
- [ ] 本地 bot 行：可 CRUD + 改绑定。
- [ ] 绑定下拉展示全部支持类型并标注已安装/未安装。
- [ ] 有活跃任务的 bot：绑定禁用 + 删除禁用，并显示锁定原因。
- [ ] 删除走 `Modal`/`RiskConfirmation` 二次确认；失败保留行 + `Toast`/in-place 提示。
- [ ] 相关单测/组件测试通过；`build` 通过。

## 3. 技术方案摘要

- `rock-bot-manager`：`listBots` 扩展为聚合三来源（本地 `BotDefinition` + `seagull-identity` 认领/专属助理 → 统一 `BotRow` 带 `source`），Remote 增加来源/权限判定字段。
- 绑定与锁定：Remote 增加 `canDelete`/`canEdit`/`installedToolTypes`；活跃任务判定复用 `activeBotIds`。
- UI：用 `AnimatedRows` + `Tag`（来源）+ `StateDot`（活跃）+ `Menu`（绑定）+ `Modal`（删除确认）重构面板。

### 影响范围

- **Rock 仓库**：`rock-bot-manager`（host service + client panel）、`seagull-identity`（暴露认领/专属助理清单）。
- **Seagull 后端**：无。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-009_DEVELOPMENT.md) | done |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖：`rock-tool-inventory` 已装探测、`seagull-identity` 认领同步。
- UI 规范：`workspace/rock/docs/rules/UI.md`。
