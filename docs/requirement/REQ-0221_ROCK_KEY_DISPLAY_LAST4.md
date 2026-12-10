# Requirement: REQ-0221_ROCK_KEY_DISPLAY_LAST4

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0221 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [CONNECTOR_KEY_UX_OPTIMIZATION_PLAN](../plan/CONNECTOR_KEY_UX_OPTIMIZATION_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-12-11 |
| 最后更新 | 2026-12-11 |

## 2. 需求描述

### 2.1 背景

Rock 设置-连接器编辑页的 key 展示沿用「前 8 位 + `***`」的旧格式（`sk-conne***`），与统一后的 `sk-connector-{后四位}` 格式不一致。

### 2.2 目标

Rock 设置-连接器编辑页 key 展示对齐 `sk-connector-{后四位}` 格式。

### 2.3 验收条件

- [x] `getKeyView().maskedKey` 返回 `sk-connector-XXXX`（后四位）
- [x] 设置-连接器页显示 `sk-connector-XXXX`（`ConnectorSection.tsx` 随 `maskKey` 生效）
- [x] rock 仓库单测通过

## 3. 技术方案摘要

- `workspace/rock/packages/rock/rock-onboarding/src/service.ts`：`maskKey` 由 `${key.slice(0,8)}***` 改为 `sk-connector-` + 后四位（rock 本地持久化明文 `record.key`，直接取 `key.trim().slice(-4)`）
- `src/types.ts`：`maskedKey` 注释更新为 `sk-connector-cd34`
- `tests/rock-onboarding.spec.ts`：`maskedKey` 断言更新为新格式

### 影响范围

- **后端**：无
- **前端**：`workspace/rock/packages/rock/rock-onboarding/`（service / types / tests；`ConnectorSection.tsx` 无需改）
- **数据库**：无
- **API**：无接口变更

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0221_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- Rock 为独立 git 仓库（`workspace/rock`），本需求在 rock 内独立提交并合并（commit `cf7eb6b23f`）。
- 需求原编号 REQ-0216 与全局编号 `SKILL_MD_EDITOR_PLAN` 的 REQ-0216 冲突，收尾时重新分配为 REQ-0221。
