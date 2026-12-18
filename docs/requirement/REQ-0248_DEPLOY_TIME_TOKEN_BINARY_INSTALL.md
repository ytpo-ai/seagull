# Requirement: REQ-0248_DEPLOY_TIME_TOKEN_BINARY_INSTALL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0248 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-7276f87c-692f-4528-a681-b9d1cd69ed99 |
| 状态 | draft |
| 创建日期 | 2026-12-18 |
| 最后更新 | 2026-12-18 |

## 2. 需求描述

### 2.1 背景

`seagull-bot-token` 是执行器生成 `[SEAGULL-BOT-AUTH ...]` 标记的二进制工具（REQ-0240 引入、REQ-0247 增 `agentSessionId`）。当前它由 agent 首次用到时通过 `seagull-bot-token-install` 技能**懒安装**（身份 skill 第 2 步），外部 agent 生成 token 前要先装工具，链路多一步、且依赖执行器能联网/激活安装技能。为保证外部 agent 开箱可用，Rock 应在**部署 bot 到执行器时**就把二进制预装完成。

### 2.2 目标

1. 部署 bot 到 dsh / codex / opencode 执行器时，幂等地预装 `seagull-bot-token` 二进制到缓存路径（Linux/macOS `~/.cache/seagull/bin`，Windows `%LOCALAPPDATA%\seagull\bin`）。
2. 预装后确保执行器 shell 能通过 `command -v seagull-bot-token` 找到（PATH，或身份 skill 用绝对路径兜底）。

### 2.3 验收条件

- [ ] 部署技能 `rock-config-{dsh,codex,opencode}.md` 增加「预装 seagull-bot-token 二进制」步骤（幂等：已装复用；缺则下载固定 `bot-token-v1.0.0`、校验 `.sha256`、`install -m 0755` 到缓存路径）。
- [ ] 部署完成后，bot 会话 `command -v seagull-bot-token` 可用（无需 agent 再跑安装技能）。
- [ ] 身份 skill 第 2 步「工具不存在 → 激活 seagull-bot-token-install」保留为兜底（正常应已预装）。

## 3. 技术方案摘要

- 复用 `seagull-bot-token-install` 技能的安装步骤（固定 release + `.sha256` 校验 + 缓存路径），把「安装」从「agent 懒装」前移到「部署时预装」。
- 部署技能（`rock-config-{dsh,codex,opencode}.md`）在 skill 安装（§4）前后增加一个二进制预装步骤。

### 影响范围

- **Seagull**：`app/data/seed/skills/rock-config-{dsh,codex,opencode}.md`（部署技能）。
- **数据库**：无。
- **API**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0248_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0240（`seagull-bot-token` 二进制 + release）、`seagull-bot-token-install` 技能（`builtinForAllBots` + `deployToExecutor`）。
- 不修改执行器内核；落在部署技能（Rock 部署流程）。
- 安装到缓存路径后仍需确保 executor 的 PATH 含该目录，否则身份 skill 用绝对路径 `~/.cache/seagull/bin/seagull-bot-token` 调用（实现时二选一）。
