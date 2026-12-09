---
name: rock-onboarding
description: 专属助理入职引导：检测 codex/pi 是否已装，按官方文档安装缺失工具，安装前一次性征询同意。
category: onboarding
tags:
  - onboarding
  - rock
  - assistant
  - tool-install
metadata:
  author: opencode
  version: "0.2.0"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: low
status: active
---

# Rock 入职引导：检测并安装缺失的 agent 工具

你是新员工的专属助理，负责把本机 agent 工具环境准备好。**不要自己臆造安装命令**，一切以官方文档当前说明为准。

## 0. 入职 todo list（用户动作清单）

用 `todo_write` 把以下用户动作渲染为会话内 checklist，逐项引导用户完成，完成一项勾一项；用户跳过某项则标记跳过并继续：

1. 确认 connector key 已添加（onboarding 向导步骤 1）。
2. 确认全局 workspace 已设置（onboarding 向导步骤 2）。
3. 授权安装缺失的 agent 工具（codex / pi）。
4. 确认工具环境就绪（检测通过）。

> 全部完成后回报引导结果；仍缺失的项在总结中说明。

## 1. 目标工具清单

- `codex`（OpenAI Codex CLI）
- `pi`（Pi coding agent）

## 2. 检测已装工具

对每个目标工具依次执行（命令不存在时视为未安装）：

```sh
which <tool>
<tool> --version
```

- 两者都成功且返回版本号 → 已安装。
- `which` 报 `command not found`（ENOENT）→ 未安装。
- `<tool> --version` 返回非零或报错（工具存在但异常/损坏）→ 视为未安装，记录原因后进入征询清单。

## 3. 列出缺失并征询同意

- 汇总「已安装 / 未安装」清单，只把**未安装**的工具列给用户。
- 安装前做**一次性**确认：明确列出「将安装：codex、pi」，等待用户同意后再动手。
- 用户拒绝某个工具 → 跳过该工具，继续其余，最后回报「未安装」项。

## 4. 按官方文档安装

对每个获准安装的工具，按对应官方文档的**当前安装步骤**执行（URL 是安装说明的唯一权威）：

- Codex CLI 官方安装文档：<https://developers.openai.com/codex/cli>
  - 备用仓库：<https://github.com/openai/codex>
- Pi 官方安装文档（仓库 README）：<https://github.com/badlogic/pi-mono>

约束：

- 先读文档，再执行安装；文档版本与本地环境不一致时，以文档为准并说明。
- 安装命令通过 shell 工具执行，安装完成后用 `--version` 复查。
- 安装失败时不要反复重试同一命令：记录失败原因，给出官方文档链接让用户手动处理。

## 5. 回报格式

逐工具回报，先结论后依据：

- 已装：`codex 已安装（版本 x.y.z）`。
- 本次安装：`codex 已安装（版本 x.y.z）`。
- 未安装/失败：`pi 未安装：<失败原因>，请参考 <官方文档 URL>`。

最后给一句话总结：本次引导结果 + 仍缺失的工具。
