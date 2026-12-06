# Requirement: REQ-0085_BOT_ACTION_FAILURE_FEEDBACK

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0085 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_BOT_CARD_INFO_AND_INTERACTION_PLAN](../plan/ROCK_BOT_CARD_INFO_AND_INTERACTION_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-11-19 |
| 最后更新 | 2026-11-19 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

`submit` / `rebind` / `confirmDelete` 只在 `result.ok` 时处理成功，无失败分支：创建失败、删除失败、重绑失败均静默（弹窗不关、无 toast、无 in-place 错误）。违反 `workspace/rock/docs/rules/UI.md` §4「瞬时成功/失败 → 全局 Toast」+「失败保留可见数据」。

### 2.2 目标

创建 / 删除 / 重绑失败均有可见反馈；失败时保留原数据。

### 2.3 验收条件

- [ ] 创建失败：弹窗保持打开 + 弹窗内 in-place 错误（或 Toast）。
- [ ] 删除失败：保留该行 + 错误反馈。
- [ ] 重绑失败：绑定不变 + 错误反馈。
- [ ] 遵循 UI.md §4（Toast / in-place + retry），不静默。

## 3. 技术方案摘要

- `submit` / `rebind` / `confirmDelete` 增加失败分支：读取 `RemoteResult` 的错误信息，创建失败在弹窗内 in-place 展示；删除/重绑失败用 Toast 或 in-place 错误提示。
- Toast 当前仅 `tone="success"`；失败反馈优先 in-place 错误（`css.testError` 同款），如需全局 Toast 则扩展 Toast 的 error tone 或复用通用文案。

### 影响范围

- **Rock 仓库**：`rock-bot-manager`（`RockBotManagerSection.tsx` + `locales.ts`）。
- **Seagull 后端**：无。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0085_DEVELOPMENT.md) | done |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 失败文案需 i18n（en/zh），不硬编码。
