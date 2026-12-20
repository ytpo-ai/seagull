---
name: rock-runner-detection-codex
description: 专属助理调试 codex 执行器：app-server daemon 控制 socket 检测、JSON-RPC 服务通道调试，以及按官方文档引导安装启动。
category: runner
tags:
  - rock
  - assistant
  - codex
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

# codex 执行器：检测 / 调试 / 安装启动

codex 走的是 app-server daemon 的**控制 unix socket**（JSON-RPC），不是一次性 CLI 子进程。配合 `rock-runner-detection`（编排）使用；本 skill 提供 codex 的具体检测方法与服务通道调试。

## 1. 安装检测

```sh
which codex
codex --version
```

- 都成功且输出版本 → 已安装；`command not found` → 未安装，转 §4。

## 2. 运行监测（daemon 控制 socket）

```sh
ls -l ~/.codex/app-server-control/app-server-control.sock
```

- socket 存在 → daemon 已运行；不存在 → 未运行，转 §4。

## 3. 调试（服务通道冒烟）

参考实现：`packages/subagent/subagent-codex`。走控制 socket 的 JSON-RPC 完成「建会话 → 派发 → 收结果」的最小链路冒烟，用唯一 nonce 验证回传。

## 4. 安装 / 启动指导

以官方文档为准：<https://developers.openai.com/codex/cli>（备用仓库 <https://github.com/openai/codex>）。

## 5. 回报格式

```
{"ok": true/false, "summary": "<一句话结论>", "diagnostic": "<失败原因或下一步，成功时省略>"}
```
