# Plan: SEAGULL_CP_M4_QUEUE_EVALUATION（M4a · 工作队列 + 评价/Skill 闭环）

> 本文件是 [`SEAGULL_CONTROL_PLANE_PLAN`](./SEAGULL_CONTROL_PLANE_PLAN.md) 顶层 roadmap 的 **M4 里程碑 sub-plan（A 轨）**。
> M4 顶层因「领取/拉起」层体量大、单 plan 会超 3 个 requirement，已拆为**两个 sub-plan**（见 roadmap §4 M4 / §5 拆解表 / §7 风险）：
> - **A 轨（本文件）**：工作队列 + 评价/Skill 闭环——「义务传递 + 行为改进」。
> - **B 轨**：[`SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN`](./SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN.md)——外部 agent 领取/拉起（claim 端点 / harness / daemon / spawn）。
>
> 依赖关系：B 轨的 claim 端点依赖本 plan 的 Work Queue 模块落地（`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` §8 P0 前置）。故 **A 轨先于 B 轨**执行。
>
> 上游决策依据：`docs/product/DECISIONS.md` D-024（HR 自动考核 3 维 + 反馈两路）/ D-025（Skill markdown + HR 周期提炼 + 生命周期重建）/ D-028（完成 = 验收人接受）/ D-029（人机协作面向团队）/ D-030（一个队列、两种条目）；技术设计沿用 [`WORK_QUEUE.MD`](../technical/WORK_QUEUE.MD) 与 [`EVALUATION_FEEDBACK_AND_SKILL.MD`](../technical/EVALUATION_FEEDBACK_AND_SKILL.MD)。收口约束：`CEO_REVIEW.md` S2（owner 停滞失败模式 + 超时重派）/ S4（双领/重复验收竞态）/ D-028。

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | 跨模块：[AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（工作队列）· [AGENT_MG](../feature/AGENT_MG.md)（HR 考核）· [AGENT_SKILL](../feature/AGENT_SKILL.md)（生命周期）· [AGENT_MEMO](../feature/AGENT_MEMO.md)（记忆权重回流） |
| 上游 roadmap | [SEAGULL_CONTROL_PLANE_PLAN](./SEAGULL_CONTROL_PLANE_PLAN.md) §4 M4（A 轨） |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-14 |

## 2. 背景

M3 已交付「全量细节回流」（`connector_sessions` + 四类事件 + usage 聚合）。本 plan 把这些数据转成两个闭环：

1. **协作「义务传递」闭环**：工作队列承载多 agent 协作的持久义务（`需求 requirement → 任务 task → 验收 accepted`），借鉴 openrig「消息与工作分离」——inner-message 只告知，队列条目才产生义务；完成 = 验收人接受（D-028），而非 agent 自报完成。
2. **「改进力」闭环**：HR 周期性自动考核（3 维评分，复用 `agent_run_scores`/`usage`/`action-logs`）产出两路反馈（模型配置建议 + 记忆权重回流）；HR 周期从成功轨迹提炼 skill，重建 skill 生命周期（`candidate → active → deprecated`）。

核心原则：**A 轨只落「义务传递 + 改进」本体，不涉及外部 agent 如何领取/拉起执行**（那是 B 轨）。A 轨的 Work Queue 模块是 B 轨 claim 端点的前置基座。

## 3. 目标

1. **工作队列**：一个队列、两种条目（`requirement` 待规划 / `task` 可执行），`1 需求 → 1..N 任务` 父子关系；状态机（需求 `pending→planning→planned→done`；任务 `pending→in-progress→awaiting-review→accepted/rejected`）+ `owner`/`history`/`handoff`/`wake`；**领取(pull)为主 + 强制指派兜底 + 停滞超时自动重派**（收口 S2）；**完成 = 验收人接受（D-028）**。
2. **HR 自动考核**：3 维评分（`quality` 完成质量 / `costEfficiency` 成本效率 / `timeEfficiency` 时间效率）+ `overall` 加权 + 反馈两路（① 模型配置建议 → 消息中心；② 记忆权重回流 → 编排层元数据）。
3. **Skill 生命周期**：`agent_skills` 状态机迁移为 `candidate → 审核 → active → deprecated`；HR 周期扫描成功轨迹提炼 candidate；审核（HR/高管）→ active；复用现有绑定 + 场景激活链路。

## 4. 执行步骤

1. **REQ-005 · 工作队列**：新增 `work_items` schema（`type`/`parentId`/`title`/`description`/`status`/`owner`/`history`/`wakeAt`/`wakeEvent`/`planId`/`acceptedBy`/`projectId`）+ 状态机 + `work-queue.service`（CRUD/领取/强制指派/停滞重派/handoff/wake/验收）+ `work-queue.controller`（管理端点）+ 队列 UI。

2. **AGENT_MG_REQ-004 · HR 自动考核**：新增 `agent_run_evaluations` schema（3 维 + `overall` + `feedback`）+ HR 考核任务（周期性，复用 `agent_run_scores`/`usage`/`action-logs`）+ 反馈两路（模型建议 + 记忆权重回流）+ 考核 UI。

3. **AGENT_SKILL_REQ-003 · Skill 生命周期**：`agent_skills` 状态字段迁移（`active→active`、`experimental→candidate`、`deprecated→deprecated`、`disabled→deprecated`）+ HR 周期提炼成功轨迹 → candidate + 审核 → active + 生命周期 UI。

4. **测试 + 文档**：双领/重复验收竞态断言 + 停滞重派 + 敌意 QA（伪造 usage 刷爆、重复 complete、越权指派）；更新 `AGENT_RUNTIME` / `AGENT_MG` / `AGENT_SKILL` / `AGENT_MEMO` 追溯表 + 回链 roadmap §5。

## 5. Requirement 拆解

> 依 `docs/rules/REQUIREMENT.md`：A 轨的「工作队列」「HR 考核」「Skill 生命周期」是三个**独立模块、各自可独立验收**的子交付物（队列可独立 CRUD/状态机/重派验收；考核可独立产出 3 维分/建议/权重验收；skill 可独立提炼→审核→激活验收），故 **1 plan → 3 requirement**（与 roadmap §5「预计 requirement: 3」一致）。

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| AGENT_RUNTIME_REQ-005 | 工作队列（需求/任务两种条目 + 状态机 + 领取/强制指派/停滞重派 + 完成=验收人接受） | [AGENT_RUNTIME_REQ-005_WORK_QUEUE](../requirement/AGENT_RUNTIME_REQ-005_WORK_QUEUE.md) | draft |
| AGENT_MG_REQ-004 | HR 自动考核（3 维评分 + 模型建议 + 记忆权重回流） | [AGENT_MG_REQ-004_HR_AUTO_EVALUATION](../requirement/AGENT_MG_REQ-004_HR_AUTO_EVALUATION.md) | draft |
| AGENT_SKILL_REQ-003 | Skill 生命周期重建（candidate→审核→active→deprecated + HR 周期提炼） | [AGENT_SKILL_REQ-003_SKILL_LIFECYCLE](../requirement/AGENT_SKILL_REQ-003_SKILL_LIFECYCLE.md) | draft |

## 6. 关键影响点

- **后端**（`app/backend/apps/agents/src/`）：新增 `modules/work-queue/`（schema + service + controller）；扩展 `modules/runtime/`（HR 考核，复用 `agent-run-score.service` / `task-execution-scorer`）；扩展 `modules/skills/`（状态机迁移 + `skill-doc-loader` 复用）；扩展 `modules/memory/`（记忆权重回流，复用 `memory-router`/`memory-write`）。
- **数据库**：新增 `work_items`、`agent_run_evaluations`；`agent_skills` 状态字段迁移；`agent_memory` 增加权重回流字段。
- **API**：工作队列管理端点（`GET/POST/PATCH /work-queue/*`）；HR 考核端点；Skill 审核端点（复用现有 `/skills`）。
- **前端**（`app/frontend/src/pages/`）：新增工作队列页；扩展 `HRManagement.tsx`（考核）；扩展 `Skills.tsx`（生命周期管理）。
- **测试**：双领/重复验收竞态、停滞重派、敌意 QA（伪造 usage 刷爆、重复 complete、越权指派）。
- **文档**：`AGENT_RUNTIME` / `AGENT_MG` / `AGENT_SKILL` / `AGENT_MEMO` 追溯表 + roadmap §5。

## 7. 风险与依赖

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| owner 停滞（agent 忙/宕机，条目无人推进） | 任务卡死（S2 失败模式） | 停滞超时自动重派（`sweepStalled`）+ 告警；claim 租约（B 轨）与此配合 |
| 双领/重复验收竞态（S4） | 两个执行者同时领取、验收人重复 accept | 领取/验收用原子更新（`findOneAndUpdate` + 乐观锁/条件更新）+ 唯一约束 + 断言 |
| HR 考核数据缺失（`run_scores`/usage 不全） | 评分失真 | 复用 M3 30s 冲刷窗口（B2）+ 缺数据降级（维度标记不可用而非报错） |
| 记忆权重回流污染 | 被引用的坏记忆被提权重 | 仅对「引用后 outcome 好」的记忆提权；写入 `agent_memory` 编排层元数据（provenance 可溯源，护栏复用 M1） |
| Skill 旧状态迁移 | 存量 skill 状态语义漂移 | 一次性映射（见 §4 步骤 3）+ 迁移脚本 + 兼容读 |
| 依赖 | — | 依赖 M3（`connector_sessions`/事件/usage 回流）；复用 M1（`memory-router`/`memory-write` + 编排层元数据）；复用 M2（`agent_api_keys` 鉴权、`resolveRoleTier`） |

## 8. 备注

- 本 sub-plan 不承载实现级细节（`WorkItem` 字段终态、3 维评分算法、`agent_skills` 迁移脚本），下沉到 requirement + development。
- **边界**：外部 agent 如何「领取/拉起」执行属 **B 轨**（claim 端点 / harness / daemon / spawn），本 plan 只落 Work Queue 本体（数据模型 + 状态机 + 指派语义 + 停滞重派）。
- 评价反馈第③路（skill 权重）按 D-024 第一版**不做**，待 Skill 生命周期（本 plan REQ-003）落地后再连。
- 与 roadmap §4 依赖关系一致：A 轨依赖 M3；B 轨（claim）依赖 A 轨的 Work Queue 模块。
