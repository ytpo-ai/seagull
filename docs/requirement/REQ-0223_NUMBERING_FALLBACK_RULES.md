# Requirement: REQ-0223_NUMBERING_FALLBACK_RULES

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0223 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（规则/流程规范，跨 docs） |
| 所属 Plan | [NUMBER_RESERVE_TOOL_PLAN](../plan/NUMBER_RESERVE_TOOL_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-12-11 |
| 最后更新 | 2026-12-11 |

## 2. 需求描述

### 2.1 背景

编号工具上线后，plan / requirement 的编号分配需要统一口径：**有 seagull 工具走集中编号，无工具回退文件登记**，并把「文件回退可能撞号 → merge 兜底去重」写进规则，避免 agent 各按各的理解执行。

### 2.2 目标

更新规则/指导文档（含根 `AGENTS.md` 与 `seagull-bot-rd-worker` skill），统一「集中编号优先 + 文件回退」协议。

### 2.3 验收条件

- [ ] `REQUIREMENT.md` §全局编号规则含「优先 `builtin.work.number.reserve`（按 projectId）+ 无工具回退 `_INDEX.md` max+1（best-effort）」
- [ ] `PLAN.md` §1 + §2.2 step 2/8 同步上述口径
- [ ] `GIT_WORKFLOW.MD` §1.2 / §5.1 编号分配覆盖两条路径（工具 / 文件回退 + merge 兜底去重）
- [ ] `docs/plan/_INDEX.md`、`docs/requirement/_INDEX.md` 头部补「`_INDEX.md` 为可追溯镜像」说明
- [ ] 根 `AGENTS.md` 职责三含「编号分配」口径（优先 `builtin.work.number.reserve` / 回退 `_INDEX.md`）
- [ ] `seagull-bot-rd-worker` skill §3/§4.4 更新为「优先 number.reserve + 回退」并加入工具表
- [ ] 交叉引用无失效链接

## 3. 技术方案摘要

纯文档/规则改动。见 plan 文档 §5.2（逐文件改动点）。

### 影响范围

- **后端**：无。
- **前端**：无。
- **数据库**：无。
- **API**：无。
- **文档**：`docs/rules/REQUIREMENT.md`、`docs/rules/PLAN.md`、`docs/rules/GIT_WORKFLOW.MD`、`docs/rules/INDEX.md`、根 `AGENTS.md`、`docs/plan/_INDEX.md`、`docs/requirement/_INDEX.md`、`app/data/seed/skills/seagull-bot-rd-worker.md`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0223_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 纯文档改动，按 `GIT_WORKFLOW.MD` §5.2「纯文档修改」可直接在主目录/plan 分支执行，无需 worktree。
- 与 REQ-0222 无强依赖：规则可先行更新（描述目标态），工具上线后自然生效。
