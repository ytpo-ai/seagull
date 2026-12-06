# Requirement: REQ-0113_ROCK_BOT_DEPLOY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0113 |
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

bot 部署到 codex / dsh / opencode 需手工改各自配置文件 + 重启。要做成 UI 触发，由专属助理按 skill 执行。

### 2.2 目标

1. Rock 记录 bot 部署状态（`deployed` / `deploying` / `failed`），按 agent 工具区分；「未部署」= 未记录 deployed。
2. 后端触发 API：`listDeployableBots` / `deployBot(id)` / `deployAll()`；把 checklist + toolType + skill slug 交给专属助理。
3. 助理全包：按 skill 写配置 + 重启 + （dsh）收集新 token 回写 `setConnectionConfig('dsh', {url, token})`。
4. 三个 config skill 动态取配置（不写死），命名统一 `Rock/{botName}` + `{modelId}/{botName}`。
5. 部署结果回写状态。

### 2.3 验收条件

- [ ] `deployBot(id)` 能为 bot 启动专属助理 session，prompt 含 checklist + 目标工具。
- [ ] 助理按 `rock-config-{dsh|opencode|codex}` 完成配置写入 + 重启。
- [ ] dsh 部署后新 token 写入 `rockToolInventory` 的 dsh 连接（`setConnectionConfig`）。
- [ ] 部署状态持久化，重启 Rock 后保留。
- [ ] `deployAll()` 串行部署所有未部署 bot。

## 3. 技术方案摘要

- **后端**：`rock-bot-manager` 增加 deployments 存储 + `@Remote` 部署方法；复用 `resolveDebugBot` 产出 checklist；启动助理 session 复用 `launchTest` 模式。
- **skill**：`docs/skill/rock-config-{dsh,opencode,codex}.md`；dsh/opencode 已改动态；新增 codex。
- **token**：`rock-tool-inventory.setConnectionConfig('dsh', {url, token})`。

### 影响范围

- **Rock（`workspace/rock`）**：`rock-bot-manager`（store/index/types）、`rock-tool-inventory`（token 落点）。
- **Seagull**：`docs/skill/` 文案 + 同步。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| REQ-0113_DEVELOPMENT | 待落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 「未部署」= Rock 未记录该 bot 为 deployed（不探测外部配置文件）。
- 部署执行主体 = 助理全包。
- codex 配置：`~/.codex/config.toml` 的 `[model_providers.rock-<botId>]`（`base_url`/`env_key`/`wire_api=chat`），重启 `codex app-server daemon restart`。
