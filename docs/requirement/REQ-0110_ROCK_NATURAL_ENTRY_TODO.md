# Requirement: REQ-0110_ROCK_NATURAL_ENTRY_TODO

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0110 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN](../plan/ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-review |
| 创建日期 | 2026-11-21 |
| 最后更新 | 2026-11-21 |

## 2. 需求描述

### 2.1 背景

检测 / 调试 / 入职当前靠 Rock 内联方法指令（`detectPrompt` / `debugPrompt` / `serviceHint`）驱动；需改为「自然语言任务 + LLM 自检索 skill」。onboarding 需从「会话装工具」升级为「todo checklist 用户逐项完成」。

### 2.2 目标

1. detect / debug / onboarding 入口去掉内联方法指令 + `serviceHint`，只发自然语言任务描述 + 严格 JSON 契约（检测/调试面板仍需结构化回填）。
2. `assistant` preset 加 todo 工具；onboarding 读 skill 的 todo list → `todo_write` 渲染会话内 checklist，用户逐项完成。

### 2.3 验收条件

- [ ] 点「调试/检测」按钮后，专属助理经「摘要 + 检索工具」自行命中并注入对应 `rock-runner-*` / `rock-tool-detect` 执行，回严格 JSON。
- [ ] onboarding 会话内渲染 todo checklist，用户逐项完成，完成后回报 done/skipped。
- [ ] 解析失败仍降级为 `ok:false`（不抛）。

## 3. 技术方案摘要

- `rock-tool-inventory/detect.ts`：`detectPrompt` / `debugPrompt` 去掉方法指令与 `serviceHint`，保留任务描述 + JSON 契约。
- `rock-onboarding` 入口：改为自然语言任务。
- `cordis.patch.yml` `assistant` preset：加 todo 工具。

### 影响范围

- **Rock 仓库**：`rock-tool-inventory` / `rock-onboarding` / `cordis.patch.yml`。
- **后端 / 数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0110_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0109（检索工具）与 REQ-0108（工作指导检索规则 + onboarding todo list）。
