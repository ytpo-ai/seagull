# Requirement: AGENT_MG_REQ-004_HR_AUTO_EVALUATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | AGENT_MG_REQ-004 |
| 所属 Feature | [AGENT_MG](../feature/AGENT_MG.md)（Agent 管理 / HR 考核）· [AGENT_MEMO](../feature/AGENT_MEMO.md)（记忆权重回流） |
| 所属 Plan | [SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN](../plan/SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

M3 已把 `run.complete` / `llm.usage` / `tool.call` 等全量细节回流，但还没有「把数据转成改进力」的考核闭环。D-024 定案：第一版先做 HR 周期性自动考核（数据已回流、无需额外交互），3 维评分，反馈先做两路（① 模型配置建议 + ② 记忆权重）。本需求落地 HR 自动考核闭环。

### 2.2 目标

1. 3 维评分：`quality`（完成质量，`run.complete` outcome + score）/ `costEfficiency`（成本效率，`llm.usage` cost + 档位路由结果）/ `timeEfficiency`（时间效率，`step.complete`/`run.complete` 时间戳差）。
2. 综合分：`overall = 0.5·quality + 0.3·costEfficiency + 0.2·timeEfficiency`（可调权重）。
3. HR 周期考核：复用 `agent_run_scores` / `usage` / `action-logs`，周期（默认每日，可配 `HR_EVALUATION_INTERVAL`）。
4. 反馈两路：
   - ① 模型配置建议：成本效率低 → 建议降档；完成质量低 → 建议升档/换模型；推消息中心 + 写入 agent 建议。
   - ② 记忆权重回流：记录「哪条记忆被引用 + 引用后 outcome 好/坏」→ 调整 `agent_memory` 编排层元数据权重。

### 2.3 验收条件

- [ ] `agent_run_evaluations` 集合可落 3 维评分 + `overall` + `feedback`。
- [ ] HR 周期考核任务产出每 agent 的 3 维分（复用 `agent_run_scores`/usage/action-logs）。
- [ ] 模型建议（①）：低 costEfficiency 生成降档建议、低 quality 生成升档建议，推消息中心。
- [ ] 记忆权重回流（②）：引用后 outcome 好的记忆提权、差的降权，写入 `agent_memory` 编排层元数据。
- [ ] 缺数据降级：某维度数据缺失时标记不可用而非报错/误评分。
- [ ] 前端：考核 UI（扩展 `HRManagement.tsx`）展示 3 维分与建议。
- [ ] 敌意 QA：伪造 usage 刷爆不误告警、重复 complete 不重复触发考核。
- [ ] 相关测试通过；`AGENT_MG` / `AGENT_MEMO` 追溯表登记。

## 3. 技术方案摘要

- **类型**：`modules/runtime/contracts/agent-run-evaluation.types.ts`（`AgentRunEvaluation`，对齐 [`EVALUATION_FEEDBACK_AND_SKILL.MD`](../technical/EVALUATION_FEEDBACK_AND_SKILL.MD) §1.3）。
- **schema**：`schemas/agent-run-evaluation.schema.ts`（`collection: 'agent_run_evaluations'`，`runId`/`agentId`/`evaluator`/`dimensions{quality,costEfficiency,timeEfficiency}`/`overall`/`feedback{modelSuggestion,memoryWeightAdjust}`）。
- **service**：`modules/runtime/hr-evaluation.service.ts`（周期扫描 → 聚合 run_scores/usage/action-logs → 3 维评分 → 反馈两路）。
- **模型建议**：复用消息中心 + agent 建议写入；档位建议结合 D-022 档位路由结果。
- **记忆权重**：复用 M1 `memory-router`/`memory-write` 编排层元数据，写 `weight`/`provenance`（护栏复用）。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/runtime/`（新增 hr-evaluation + schema）+ `modules/memory/`（权重回流）+ 消息中心联动。
- **前端**：`app/frontend/src/pages/HRManagement.tsx`（考核展示）。
- **数据库**：新增 `agent_run_evaluations`；`agent_memory` 增加权重字段。
- **API**：HR 考核查询端点（`GET /hr/evaluations`）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/AGENT_MG_REQ-004_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **约束**：D-024（3 维 + 反馈两路）/ B2（30s 冲刷窗口，M3 已落地）/ S6（额度告警不误报）。
- **边界**：第③路（skill 权重）按 D-024 第一版不做，待 Skill 生命周期（REQ-003）落地后连；人类验收打分复用已有能力，本需求只做 HR 自动考核。
- **依赖**：M3（run_scores/usage/action-logs 回流）；复用 M1（记忆编排层元数据 + 护栏）。
