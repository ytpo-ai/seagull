# Requirement: REQ-0248_TOKEN_BINARY_PROVISION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0248 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-7276f87c-692f-4528-a681-b9d1cd69ed99 |
| 状态 | draft |
| 创建日期 | 2026-12-18 |
| 最后更新 | 2026-12-18 |

## 2. 需求描述

### 2.1 背景

`seagull-bot-token` 是执行器生成 `[SEAGULL-BOT-AUTH ...]` 标记的二进制（REQ-0240 引入、REQ-0247 增 `agentSessionId`）。当前由 agent 首次用到时经 `seagull-bot-token-install` 技能**懒装**（下载 GitHub Releases + 校验 + 装到 `~/.cache/seagull/bin`），链路多一步、依赖执行器联网/激活技能。为保证外部 agent 开箱可用，改为**把工具源码 + 预编译 bin 迁到 rock 仓，由 Rock 在 workspace 建立时按 OS 一次性复制到执行器可见路径**。

### 2.2 目标

1. 把 `seagull-bot-token` 源码 + 预编译 bin 包迁到 `rock/packages/rock/exec_tools/seagull-bot-token/`（随仓提交，多 OS/arch）。
2. Rock workspace 建立（onboarding）时，按本地 OS/arch 把对应 bin 复制到执行器可见路径：Linux/macOS `~/.cache/seagull/bin/seagull-bot-token`，Windows `%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`。
3. 之后 bot 会话 `command -v seagull-bot-token` 可用，无需 agent 再装、无需联网下载。

### 2.3 验收条件

- [ ] `rock/packages/rock/exec_tools/seagull-bot-token/` 含 Go 源码 + 各 OS/arch 预编译 bin。
- [ ] onboarding 后 `~/.cache/seagull/bin/seagull-bot-token` 存在且可执行（按本地 OS/arch 复制）。
- [ ] bot 会话 `command -v seagull-bot-token` 可用（无需 agent 跑 `seagull-bot-token-install`）。
- [ ] 身份 skill 第 2 步「工具不存在 → 激活 seagull-bot-token-install」保留为兜底。

## 3. 技术方案摘要

- **迁仓**：`tools/seagull-bot-token`（Go 源码）→ `rock/packages/rock/exec_tools/seagull-bot-token`（源码 + `bin/` 预编译）。
- **安装**：Rock onboarding/workspace 建立时按本地 OS/arch 选 bin → 复制到 `~/.cache/seagull/bin/`。
- **退役 GitHub Releases 下载路径**（`release-bot-token.yml`、`seagull-bot-token-install` 的下载逻辑），token 二进制与 `rock-llm-relay` 验签同仓、版本天然一致。

### 影响范围

- **Rock**：`packages/rock/exec_tools/seagull-bot-token/`（新增，源码 + bin）、`rock-onboarding`（或 `rock-workspace`）复制步骤。
- **Seagull（根仓）**：删除 `tools/seagull-bot-token/`、`.github/workflows/release-bot-token.yml`；`bot-identity.util.ts` 去掉 `BOT_TOKEN_RELEASE_TAG` pin。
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

- 依赖 REQ-0240（`seagull-bot-token` 二进制）、REQ-0247（`agentSessionId` 格式）。
- `~/.cache/seagull/bin/` 是执行器可见安装点（缓存被清可从 rock 仓 bin 重新复制）；onboarding 幂等。
- 不修改执行器内核；落在 rock 仓工具 + Rock onboarding 流程。
