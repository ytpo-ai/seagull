---
name: seagull-bot-token-install
description: 安装项目 bot token 工具 seagull-bot-token：先检查是否已安装，未安装则从 GitHub Releases 下载固定版本、校验 .sha256、chmod +x 并落地缓存路径（Linux/macOS/Windows）。
category: config
tags:
  - seagull
  - bot-token
  - install
  - project-auth
metadata:
  author: dsh
  version: "0.1.0"
  language: zh-CN
  applies_to:
    - connector
    - seagull
  risk_level: low
  builtinForAllBots: true
  deployToExecutor: true
---

# 安装 seagull-bot-token（项目 bot token 工具）

把 `seagull-bot-token` 安装到本机，供项目 bot 在项目工作目录内生成鉴权 token 标记（`[SEAGULL-BOT-AUTH v1 ...]`）。本技能是「先检查、后安装」的通用安装步骤，缺工具时按此执行。

## 1. 先检查是否已安装（幂等，已装则直接复用）

- `command -v seagull-bot-token`（或直接 `seagull-bot-token --version`）。
- 已安装且 `--version` 返回正常 → 无需安装，直接返回。
- 检查缓存路径是否已有可用版本：
  - Linux/macOS：`~/.cache/seagull/bin/seagull-bot-token`
  - Windows：`%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`
  - 存在且可执行 → 加入 PATH 后直接使用；网络不可用时也以缓存版本为准。

## 2. 下载固定版本

- 固定 release：`bot-token-v1.0.0`（与 token 协议版本 v1 绑定，**不要混用其他版本**）。
- 下载地址：`https://github.com/ytpo-ai/seagull/releases/tag/bot-token-v1.0.0`。
- 资产命名：`seagull-bot-token-<os>-<arch>`（Windows 为 `.exe`），同时下载同名 `.sha256` 校验文件。

| os | arch | 资产 |
|----|------|------|
| linux | amd64 / arm64 | `seagull-bot-token-linux-<arch>` |
| darwin | amd64 / arm64 | `seagull-bot-token-darwin-<arch>` |
| windows | amd64 / arm64 | `seagull-bot-token-windows-<arch>.exe` |

## 3. 校验并安装

Linux/macOS：

```bash
mkdir -p ~/.cache/seagull/bin
sha256sum -c seagull-bot-token-<os>-<arch>.sha256    # macOS 用：shasum -a 256 -c
install -m 0755 seagull-bot-token-<os>-<arch> ~/.cache/seagull/bin/seagull-bot-token
```

Windows（PowerShell）：校验哈希后把 `seagull-bot-token-windows-<arch>.exe` 放到 `%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`，并确保该目录在 `PATH`。

## 4. 缓存与复用

- 缓存路径：`~/.cache/seagull/bin/seagull-bot-token`（Windows：`%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`）。
- 已缓存且校验通过 → 直接复用，无需重复下载；网络不可用 → 使用缓存版本。

## 5. 失败处理

- 下载失败 / `.sha256` 校验不通过 → 报告错误并停止，**不要跳过校验直接运行**。
- 安装完成后回到调用方（bot 身份 skill）继续生成 token 标记。
