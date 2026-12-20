---
name: rock-runner-detection
description: 专属助理工具检测编排：定义推荐检测命令与检测顺序；每个工具的具体检测方法见对应 rock-runner-detection-<tool>。
category: runner
tags:
  - rock
  - assistant
  - detection
  - runner
metadata:
  author: opencode
  version: "0.1.0"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: low
---

# 工具检测编排

检测目标是判断每个执行器「是否已安装」「是否有常驻服务 / daemon 在运行」，以及「客户端类型（GUI/TUI）」「根目录」「配置根目录」「启动命令」（能确定才填）。本 skill 只定义**推荐命令与检测顺序**；每个工具的具体方法（端口、发现文件路径、协议）在对应 `rock-runner-detection-<tool>` 中，检测时需一并检索。

## 1. 推荐检测命令（按顺序）

1. `which <command>` —— 判断是否已安装（ENOENT = 未安装）。
2. `<command> --version` —— 拿版本号。
3. `pgrep -f '<command>'` / `lsof -i :<port>` / 端口健康检查 —— 判断常驻服务是否在运行。
4. 读取该工具的服务发现文件（路径见对应 `rock-runner-detection-<tool>`）。

## 2. 检测顺序

先「安装态」（which / --version），再「运行态」（进程 / 端口 / 发现文件），逐工具推进。

## 3. 与 runner skill 的配合

- 检测场景：本 skill（编排）+ 所有被检测工具的 `rock-runner-detection-<tool>`（具体方法）都需检索。
- 每个工具的具体端口 / 发现文件 / 服务协议，以 `rock-runner-detection-<tool>` 为准，本 skill 不重复。

## 4. 回报格式

1. 一个 Markdown 表格：执行器 | 是否安装 | 是否运行 | 版本 | 客户端类型。
2. 一个 ```json 代码块：JSON 数组，每项 `{"id":"<执行器id>","installed":true/false,"running":true/false,"version":"<版本或省略>","clientType":"gui|tui（能确定才填）","rootDir":"<根目录或省略>","configRootDir":"<配置根目录或省略>","startupCommand":"<启动命令或省略>"}`。
