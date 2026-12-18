# Requirement: REQ-0249_BOT_TOKEN_INSTALL_DEPLOY_ABSOLUTE_PATH

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0249 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-7276f87c-692f-4528-a681-b9d1cd69ed99 |
| 状态 | draft |
| 创建日期 | 2026-12-19 |
| 最后更新 | 2026-12-19 |

## 2. 需求描述

### 2.1 背景

REQ-0248 已实现：`seagull-bot-token` 源码 + 预编译 bin 迁到 `rock/packages/rock/exec_tools/`，由 `rock-workspace` 在 workspace 建立时按 OS 复制到 `~/.cache/seagull/bin/`。但有两处需修：

1. 身份 skill 仍用 `command -v seagull-bot-token` / 裸 `seagull-bot-token` 调用（依赖 PATH），而 DSH 的 bot 会话 shell 是 `bash -c`（非交互、非 login，不 source rc 文件），且未把 `~/.cache/seagull/bin` 注入 PM2 启动环境 → `command -v` 不命中。
2. install 放在 `rock-workspace`（onboarding，纯代码逻辑），无法测试工具是否可执行。

### 2.2 目标

1. 把 install 从 `rock-workspace` 移到 **bot 部署过程**（部署技能）：先 `test -x ~/.cache/seagull/bin/seagull-bot-token`，未装则按 OS 从 rock exec_tools bin 复制。
2. 身份 skill 改用绝对路径调用：Linux/macOS `~/.cache/seagull/bin/seagull-bot-token`，Windows `%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`（零 PATH 注入）。

### 2.3 验收条件

- [ ] 部署 bot 时：缺工具则从 exec_tools 复制到 `~/.cache/seagull/bin/`，已装则跳过（幂等）。
- [ ] 身份 skill 文案用绝对路径调用（不再 `command -v` / 裸名）。
- [ ] `rock-workspace` 移除「复制到缓存」步骤（回归初始化职责）。
- [ ] 身份 skill 第 2 步「激活 seagull-bot-token-install」保留兜底。

## 3. 技术方案摘要

- 部署技能 `rock-config-{dsh,codex,opencode}.md` 加 check-then-install：`test -x` → 缺失则复制 rock exec_tools bin。
- `bot-identity.util.ts` 绝对路径调用。
- `rock-workspace` 移除复制逻辑（回归初始化职责）。

### 影响范围

- **Rock**：`rock-workspace`（移除复制步骤）。
- **Seagull**：部署技能 `rock-config-{dsh,codex,opencode}.md`（check-then-install）、`bot-identity.util.ts`（绝对路径）。
- **数据库**：无。
- **API**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0249_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 修正 REQ-0248 的安装/调用机制（install 时机 + 绝对路径）。
- DSH bot 会话 `bash -c` 非交互非 login，故用绝对路径而非 PATH 注入。
- 不修改执行器内核；落在部署技能 + 身份 skill + rock-workspace。
