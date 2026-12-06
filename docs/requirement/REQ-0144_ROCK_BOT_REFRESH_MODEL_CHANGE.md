# Requirement: REQ-0144_ROCK_BOT_REFRESH_MODEL_CHANGE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0144 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_BOT_REFRESH_AND_MODEL_CHANGE_PLAN](../plan/ROCK_BOT_REFRESH_AND_MODEL_CHANGE_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-c5d1174a-9432-4067-9802-53bda399196b |
| 状态 | done |
| 创建日期 | 2026-11-26 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

Seagull 上修改 bot（模型）后，Rock 端 bot 管理页不会自动刷新，且没有刷新按钮。部署记录不保存「已部署模型」，无法判断当前模型与已部署到外部工具的模型是否一致。单 bot 部署路径在解析 checklist 前不同步 identity，可能把旧模型写进外部工具。

### 2.2 目标

- Rock bot 管理页工具栏提供「刷新」按钮，重新拉取 bot 列表（含 identity re-sync）与部署状态。
- 部署成功时记录写入外部工具的模型；bot 已部署且当前模型与已部署模型不一致时，在卡片与详情抽屉提示「模型已改变」，并提供「重新部署」入口。
- 「重新部署」保证把新模型写进外部工具配置（部署前 re-sync identity，成功后回写 `deployedModel`）。

### 2.3 验收条件

- [ ] Rock bot 管理页工具栏有「刷新」按钮，点击后 bot 列表与部署状态更新。
- [ ] 部署成功时 `deployments.json` 的该 bot 记录包含 `deployedModel`。
- [ ] 云端 bot 已部署且模型变化时，卡片显示「模型已改变」提示并出现「重新部署」按钮。
- [ ] 详情抽屉展示「已部署模型」字段与模型变化提示。
- [ ] 单 bot「重新部署」使用新模型写外部工具配置，成功后「模型已改变」提示消失。
- [ ] 历史部署记录缺 `deployedModel` 时，不误报「模型已改变」。

## 3. 技术方案摘要

- **数据层**：`DeploymentRecord`/`BotDeploymentRow` 新增 `deployedModel?`；`BotRow` 新增 `modelId?`（云端 bot 原始 `BotModelInfo.model`）。`listDeployableBots` 下发 `deployedModel`；`settleDeploy` 成功时写入 `deployedModel = checklist.modelId`。
- **刷新**：`RockBotManagerSection` 工具栏加刷新按钮，复用既有 `refresh()` + `refreshDeployments()`。
- **判定**：`bot-card-state.ts` 新增 `currentModelId()`/`modelChanged()`；`cardCtas()` 对「已部署且模型已变」返回 `['deploy']`。
- **重新部署**：`deployBot()` 解析 checklist 前 re-sync identity，保证拿到新模型。

### 影响范围

- **Rock**：`@rock/rock-bot-manager`（types/unify/index + client 组件/state/locales/CSS + 单测）。
- **Seagull 后端**：无。
- **数据库**：无（部署状态落 Rock 本地 JSON）。
- **API**：`listBotsUnified`/`listDeployableBots` 返回类型新增可选字段（纯新增）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0144_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 部署会话由专属助理发起，被部署 bot 仅为目标对象；本需求不改助理会话。
- 模型变化检测仅对云端 bot（claimed）生效；本地 bot 不可部署。
- Rock 为独立 git 仓库，需与 Seagull 主仓库分开提交。
