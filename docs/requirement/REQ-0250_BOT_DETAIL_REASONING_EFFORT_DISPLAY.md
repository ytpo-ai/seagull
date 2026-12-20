# Requirement: REQ-0250_BOT_DETAIL_REASONING_EFFORT_DISPLAY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0250 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_MODEL_REASONING_LEVEL_PLAN](../plan/AGENT_MODEL_REASONING_LEVEL_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-30edd44a-c161-4159-bfa8-476d06d25e4d |
| 状态 | draft |
| 创建日期 | 2026-12-20 |
| 最后更新 | 2026-12-20 |

## 2. 需求描述

### 2.1 背景

REQ-0243 已在 bot 编辑弹窗的「模型设置」tab 中提供「默认推理等级」选择器，但 bot 详情页「基础信息 → 模型」区块未展示该档位，用户无法在详情页确认当前 bot 使用的推理等级设置。

### 2.2 目标

1. bot 详情页「基础信息 → 模型」区块只读展示当前 bot 的默认推理等级。
2. 展示语义与编辑弹窗保持一致（启用且有 effort 时显示档位，否则显示「跟随模型」）。

### 2.3 验收条件

- [ ] 详情页「基础信息 → 模型」区块出现「推理等级」字段。
- [ ] `agent.model.reasoning.enabled` 为真且存在 `effort` 时显示该档位（`none/minimal/low/medium/high/xhigh`）。
- [ ] 未启用或无 `effort` 时显示「跟随模型」。
- [ ] 在编辑弹窗将默认推理等级设为 `high` 保存后，刷新详情页显示 `high`；改为「跟随模型」后刷新显示「跟随模型」。
- [ ] 前端类型检查/构建通过；无后端、API、数据库、执行器改动。

## 3. 技术方案摘要

### 3.1 文件级指导说明

| 文件（修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/frontend/src/components/agent-detail/BasicInfoTab.tsx` | 在「模型」`Section` 的 `<dl>` 内（「模型 ID」之后）新增 `<Field label="推理等级">{reasoningLabel}</Field>` | `const reasoningEffort = agent.model?.reasoning?.enabled ? agent.model.reasoning.effort : undefined;` `reasoningLabel = reasoningEffort || '跟随模型'`；档位值域取 `AIModel['reasoning']['effort']` | 与编辑弹窗初始化逻辑一致；不需要新增接口字段或类型 |

### 影响范围

- **后端**：无
- **前端**：`app/frontend/src/components/agent-detail/BasicInfoTab.tsx`
- **数据库**：无
- **API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0250_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 本需求为 PLAN-0302 的 enhance（补充展示），沿用 plan 分支 `PLAN-0302/feat/agent-reasoning-level`。
- 编辑入口仍为详情页「编辑」→「模型设置」tab，本需求不改变编辑交互。
- 展示口径以 `agent.model.reasoning` 为准，与 `EditAgentModal` 的初始化取值逻辑一致。
