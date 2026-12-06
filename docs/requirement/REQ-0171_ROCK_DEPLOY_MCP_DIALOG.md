# Requirement: REQ-0171_ROCK_DEPLOY_MCP_DIALOG

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0171 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-8a4fe426-e714-4bac-84de-665be0fe14f7 |
| 状态 | done |
| 创建日期 | 2026-11-28 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

Rock 部署 bot 时不应**主动**把 bot MCP 工具写进外部 agent 配置；应由用户在部署时显式确认。

### 2.2 目标

点击「部署 bot」按钮后，弹窗询问**是否部署该 bot 的 MCP 工具**；用户确认后才写 MCP 配置（bot key / project key）。

### 2.3 验收条件

- [ ] 部署 bot 时不再主动部署 MCP 工具。
- [ ] 点击部署按钮 → 弹窗询问「是否部署 bot 的 MCP 工具」。
- [ ] 确认后才写 MCP 配置到外部 agent（dsh/opencode）；取消则不写。

## 3. 技术方案摘要

- Rock 仓库 `rock-bot-manager` / 部署流（`deployBot`）：部署按钮回调中插入确认弹窗，确认后调用 MCP 配置写入逻辑。
- 与「bot key 首选 / project key 备选」的选 key 规则联动（Rock 写配置时按是否 onboarded 选 key）。

### 影响范围

- **后端（Rock 仓库）**：`rock-bot-manager`（deployBot 流程）、部署 UI。
- **前端（Rock）**：部署按钮弹窗。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0171_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖「MCP 配置写入」能力（Rock 写 dsh/opencode MCP server 配置），与 REQ-0167 网关双 key 鉴权联动。
- 内部 runtime 的「MCP 接入产品设计」为独立后续 plan，不在本需求内。
