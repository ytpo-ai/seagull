# Requirement: REQ-0114_ROCK_BOT_DEPLOY_UI

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0114 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / bot 部署） |
| 所属 Plan | [ROCK_BOT_DEPLOY_UI_PLAN](../plan/ROCK_BOT_DEPLOY_UI_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-22 |
| 最后更新 | 2026-11-22 |

## 2. 需求描述

### 2.1 背景

部署能力（REQ-0113）需要 UI 入口：bot 管理页批量部署 + 单卡部署。

### 2.2 目标

1. bot 管理页顶部「部署 bot」按钮，点击弹框列出未部署 bot，含「一键部署」按钮。
2. 每个 bot 卡片有「部署」按钮，点击直接部署该 bot 到其绑定的 agent 工具。
3. 部署中 / 完成 / 失败状态在 UI 可见。
4. 文案 i18n，复用 `ui-primitives` + `--dsw-*` token。

### 2.3 验收条件

- [ ] 管理页「部署 bot」→ 弹框列出未部署 bot + 「一键部署」。
- [ ] 单卡「部署」→ 触发该 bot 部署。
- [ ] 部署状态（deploying/deployed/failed）实时/轮询可见。
- [ ] 未部署/已部署列表正确（读 Rock 部署状态）。

## 3. 技术方案摘要

- 前端 `rock-bot-manager/client`：新增部署按钮 + 弹框组件；读 `listDeployableBots` / `listDeployments`；调 `deployBot` / `deployAll`；轮询 `deploymentState`。
- 后端 API 由 REQ-0113 提供。

### 影响范围

- **Rock（`workspace/rock`）**：`rock-bot-manager/src/client/*`（页面/卡片/弹框/文案）。
- **Seagull 后端**：无。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| REQ-0114_DEVELOPMENT | 待落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0113 的后端 API。
- UI 规范见 `workspace/rock/docs/rules/UI.md`。
