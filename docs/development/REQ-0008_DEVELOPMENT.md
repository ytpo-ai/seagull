# Development: REQ-0008_HR_AUTO_EVALUATION（HR 自动考核）

> 关联 Plan：`docs/plan/SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN.md` · Requirement：`docs/requirement/REQ-0008_HR_AUTO_EVALUATION.md`
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0008_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 结论

落地 HR 自动考核闭环（D-024 第一版）：3 维评分 + 反馈两路。

- `agent_run_evaluations` 集合：`dimensions{quality,costEfficiency,timeEfficiency}` + `overall` + `feedback{modelSuggestion,memoryWeightAdjust}`。
- 3 维纯函数：`quality=score/100`；cost/time 按「预算内→1，超预算按比例衰减」。
- `overall = 0.5·quality + 0.3·costEfficiency + 0.2·timeEfficiency`。
- 反馈两路：① 模型建议（降档/升档/换模型，结合 D-022）；② 记忆权重回流（复用 `MemoryGuardrailService.recordEvaluation`）。
- 端点 `/hr/evaluations`（list/evaluate/memory-weight）+ 前端考核页。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| 维度来源 | `run_scores.score`（质量）+ cost/duration 预算（成本/时间），由调用方聚合 `RunMetrics[]` 传入 |
| 反馈②记忆权重 | 复用 M1 编排层元数据护栏（`recordEvaluation` 写 `outcomeScore/importance`），不新建体系 |
| 周期调度 | v1 提供 `POST /hr/evaluations/evaluate` 手动触发，周期 cron 未接 scheduler seed |
| 缺数据降级 | 维度函数对 `NaN`/空 runs 返回 0，不抛错（标记不可用而非误评分） |

## 3. 实现改动

- `schemas/agent-run-evaluation.schema.ts`：`agent_run_evaluations` 集合。
- `modules/hr-evaluation/contracts/hr-evaluation.types.ts`：`computeDimensions`/`computeOverall`/`suggestModel` 纯函数。
- `modules/hr-evaluation/hr-evaluation.service.ts`：`evaluateAgent`/`applyMemoryWeight`/`list`。
- `modules/hr-evaluation/hr-evaluation.controller.ts` + `hr-evaluation.module.ts`。
- `app.module.ts`：注册 `HrEvaluationModule`。
- 前端：`pages/HrEvaluations.tsx` + `services/hrEvaluationService.ts` + 路由/导航（Evaluation）。

## 4. 验证结果

- `hr-evaluation.service.spec.ts` 6 用例通过：维度计算（预算内/超预算衰减）/综合分权重/模型建议四分支/evaluateAgent 持久化/applyMemoryWeight 调 memoryGuardrail。
- `build:agents` + 前端编译通过；ESLint 通过。

## 5. 遗留 / 待确认

- **周期调度**：cron 未接（scheduler seed），当前靠手动触发或外部定时调用。
- **模型建议推消息中心**：建议已写入 evaluation.feedback.modelSuggestion，推消息中心 + agent 建议落盘未接（依赖 message-center 基建）。
- **记忆引用→outcome 联动**：`applyMemoryWeight` 接收调整项，但「哪条记忆被哪次 run 引用 + outcome」的自动关联尚未实现（需 M3 事件的 provenance 追踪）。
