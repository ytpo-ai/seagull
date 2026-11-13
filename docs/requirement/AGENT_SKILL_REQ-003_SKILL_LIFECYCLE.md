# Requirement: AGENT_SKILL_REQ-003_SKILL_LIFECYCLE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | AGENT_SKILL_REQ-003 |
| 所属 Feature | [AGENT_SKILL](../feature/AGENT_SKILL.md)（技能管理与绑定） |
| 所属 Plan | [SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN](../plan/SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

现有 `agent_skills` 状态为 `active/experimental/deprecated/disabled`，是「发布状态」而非「生命周期」；产品决策 D-025 定案 skill 生命周期为 `candidate → 审核 → active → deprecated`，由 HR 周期从成功执行轨迹提炼 candidate，经审核（HR/高管）激活。本需求重建 skill 生命周期 + HR 周期提炼闭环。

### 2.2 目标

1. 生命周期：`candidate → 审核 → active → deprecated`（新增 `candidate` 态 + 审核动作）。
2. 状态迁移：存量 `active→active`、`experimental→candidate`、`deprecated→deprecated`、`disabled→deprecated`（一次性迁移）。
3. HR 周期提炼：扫描成功执行轨迹（`tool.call` 序列 + `step` 结果）→ 聚类相似成功模式 → 生成 candidate skill 草案。
4. 审核：HR/高管审核 candidate → active（或驳回）。
5. 绑定 + 场景激活：复用现有 `Agent.skills` 绑定 + `shouldActivateSkillContent` 场景激活链路。

### 2.3 验收条件

- [ ] `agent_skills` 支持 `candidate` 状态 + 审核动作（`promote`/`reject`）。
- [ ] 存量状态迁移脚本可执行，映射正确（见 §2.2）。
- [ ] HR 周期提炼能从成功轨迹生成 candidate skill（含 `provenance.refRunIds`）。
- [ ] 审核：candidate → active（通过）/ 驳回（拒绝）；active → deprecated（失效）。
- [ ] 绑定/场景激活链路对 candidate/active 语义正确（candidate 不参与新绑定推荐）。
- [ ] 前端：Skill 生命周期管理 UI（扩展 `Skills.tsx`）。
- [ ] 相关测试通过；`AGENT_SKILL` 追溯表登记。

## 3. 技术方案摘要

- **schema**：`schemas/agent-skill.schema.ts` 状态字段迁移（新增 `candidate`，语义收敛为 `candidate/active/deprecated`；`experimental`/`disabled` 迁移为 `candidate`/`deprecated`）。
- **service**：`modules/skills/skill-lifecycle.service.ts`（`promote`/`reject`/`deprecate`）+ `modules/skills/skill-synthesis.service.ts`（HR 周期扫描成功轨迹 → 聚类 → 生成 candidate）。
- **复用**：`skill-doc-loader.service.ts`（markdown 形态）+ 现有绑定/激活链路（`agent.service` 的 `shouldActivateSkillContent`）。
- **provenance**：`source: 'hr-synthesis' | 'manual'` + `refRunIds`，可溯源（对齐 [`EVALUATION_FEEDBACK_AND_SKILL.MD`](../technical/EVALUATION_FEEDBACK_AND_SKILL.MD) §2.2）。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/skills/`（新增 lifecycle + synthesis service）+ `schemas/agent-skill.schema.ts`。
- **前端**：`app/frontend/src/pages/Skills.tsx`（生命周期管理）。
- **数据库**：`agent_skills` 状态字段迁移（脚本）。
- **API**：复用 `/skills` + 新增 `/skills/:id/review`（审核）等。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/AGENT_SKILL_REQ-003_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **约束**：D-025（markdown 形态 + HR 周期提炼 + 生命周期重建）/ FEATURE.md §3.3（代码负责路由、Skill 承载场景策略）。
- **边界**：市场 skill 检测（远期）第一版不做；skill 权重（第③路）待本需求落地后连；skill 结构预留「可打包/可分发」余地（`id` 稳定、`provenance` 可溯源、`content` 自包含）。
- **依赖**：M3（成功轨迹事件回流）；复用现有 skills 模块（`skill.service`/`skill-doc-loader`）。
