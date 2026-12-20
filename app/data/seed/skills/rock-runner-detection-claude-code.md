---
name: rock-runner-detection-claude-code
description: 专属助理调试 claude-code 执行器：安装检测、CLI 冒烟，以及按官方文档引导安装启动（claude-code 当前无长驻 daemon）。
category: runner
tags:
  - rock
  - assistant
  - claude-code
  - detection
  - runner
metadata:
  author: opencode
  version: "0.1.0"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: medium
---

# claude-code 执行器：检测 / 调试 / 安装启动

claude-code 当前**无长驻 daemon / server**，Rock 委派走一次性 CLI；「调试」= 安装检测 + 最小 CLI 冒烟。配合 `rock-runner-detection`（编排）使用。

## 1. 安装检测

```sh
which claude
claude --version
```

## 2. 运行监测

claude-code 无常驻服务，不探测端口 / 发现文件；运行态 = CLI 可执行。

## 3. 调试（CLI 冒烟）

用唯一 nonce 作为最小任务跑一次 `claude`，验证可执行且回传正确。

## 4. 安装 / 启动指导

以官方文档为准：<https://docs.anthropic.com/en/docs/claude-code>。

## 5. 回报格式

```
{"ok": true/false, "summary": "<一句话结论>", "diagnostic": "<失败原因或下一步，成功时省略>"}
```
