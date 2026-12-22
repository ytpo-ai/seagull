---
name: seagull-bot-token-install
description: 兜底恢复 bot token 工具 seagull-bot-token：先检查是否已由 Rock 在 bot 部署时预装，缺失则从 Rock 随仓的预编译 bin 重新复制到缓存路径并 chmod +x（Linux/macOS/Windows）。
category: config
tags:
  - seagull
  - bot-token
  - install
  - project-auth
metadata:
  author: dsh
  version: "0.2.0"
  language: zh-CN
  applies_to:
    - connector
    - seagull
  risk_level: low
  builtinForAllBots: true
  deployToExecutor: true
---

# 恢复 seagull-bot-token（项目 bot token 工具）

`seagull-bot-token` 已随 Rock 仓提交源码 + 预编译 bin（`packages/rock/exec_tools/seagull-bot-token/bin/`，覆盖 `linux`/`darwin`/`windows` × `amd64`/`arm64`），Rock 在 bot 部署时会按本地 OS/arch 复制到执行器可见缓存路径。本技能是「先检查、后恢复/更新」的兜底步骤：只有预装缺失或版本低于 `1.1.0` 时按此执行，无需联网下载。

## 1. 先检查是否已安装（幂等，已装则直接复用）

- `command -v seagull-bot-token`（或直接 `seagull-bot-token --version`）。
- 已安装且 `--version` 返回 `1.1.0` 或更高版本 → 无需恢复，直接返回；低于 `1.1.0` → 视为需要更新，按第 2 步复制覆盖。
- 检查缓存路径是否已有可用版本：
  - Linux/macOS：`~/.cache/seagull/bin/seagull-bot-token`
  - Windows：`%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`
  - 存在且可执行且版本 ≥ `1.1.0` → 加入 PATH 后直接使用；版本低于 `1.1.0` → 按第 2 步覆盖。

## 2. 从 Rock 随仓 bin 重新复制（不联网下载）

预装缺失时，从 Rock 安装目录（或仓库 checkout）的 `packages/rock/exec_tools/seagull-bot-token/bin/` 按本地 OS/arch 选择对应资产复制到缓存路径。

| os | arch | 资产 |
|----|------|------|
| linux | amd64 / arm64 | `seagull-bot-token-linux-<arch>` |
| darwin | amd64 / arm64 | `seagull-bot-token-darwin-<arch>` |
| windows | amd64 / arm64 | `seagull-bot-token-windows-<arch>.exe` |

Linux/macOS（把 `<rock>` 替换为 Rock 安装目录/仓库根）：

```bash
mkdir -p ~/.cache/seagull/bin
install -m 0755 <rock>/packages/rock/exec_tools/seagull-bot-token/bin/seagull-bot-token-<os>-<arch> ~/.cache/seagull/bin/seagull-bot-token
```

Windows（PowerShell）：把 `seagull-bot-token-windows-<arch>.exe` 复制到 `%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`，并确保该目录在 `PATH`。

## 3. 失败处理

- 找不到 Rock 随仓的 bin（无法定位 `<rock>` 安装目录/仓库）→ 报告错误并停止，**不要从不可信来源下载**。
- 复制完成后回到调用方（bot 身份 skill）继续生成 token 标记。
