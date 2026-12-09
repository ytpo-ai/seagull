---
name: rock-task-receipt
description: 任务执行完成后向任务归档文件追加一行任务回执（outcome/summary/deliverables）。
category: rock
tags:
  - rock
  - task
  - receipt
metadata:
  author: opencode
  version: "0.1.0"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: low
status: active
builtinForAllBots: true
---

# 任务回执：向归档文件追加一行回执

任务执行完成后，向任务归档文件追加一行「任务回执」（一行 JSON，追加到文件末尾，不要覆盖）。

## 回执格式

```json
{"type":"task.receipt","timestamp":"<ISO-8601>","data":{"outcome":"success|failed|partial","summary":"<一句话结果>","deliverables":["<交付物说明>"],"artifactPaths":["<产出文件绝对路径>"],"reportedBy":"<botId>","completedAt":"<ISO-8601>"}}
```

## 约束

- `outcome` 取 `success` / `failed` / `partial` 之一。
- `summary` 用简体中文一句话总结结果。
- `deliverables` 列出交付物说明，`artifactPaths` 列出产出文件绝对路径。
- `reportedBy` 填当前 botId，`completedAt` 填完成时间（ISO-8601）。

## 写入方式

用 shell 追加，不要覆盖已有内容：

```sh
printf '%s\n' '<整行 JSON>' >> '<归档文件绝对路径>'
```

归档文件绝对路径见任务上下文。
