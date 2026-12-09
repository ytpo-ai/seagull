# Requirement: REQ-0209_GIT_PER_PLAN_BRANCH

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0209 |
| 所属 Feature | —（规则 / 流程规范，非产品功能） |
| 所属 Plan | [GIT_WORKFLOW_PER_PLAN_BRANCH](../plan/GIT_WORKFLOW_PER_PLAN_BRANCH_PLAN.md) |
| 所属项目 | Seagull（根仓库文档体系） |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-12-08 |
| 最后更新 | 2026-12-08 |

## 2. 需求描述

### 2.1 背景

当前 `docs/rules/GIT_WORKFLOW.MD` 采用「共享 `plan` 分支」模型，导致 plan 文档与开发代码分叉在不同分支、并行 plan 文档互相干扰、编号存在撞号风险。详见 plan 文档 §2。

### 2.2 目标

将 Git 工作流统一为「per-plan 分支」模型：

1. 分支命名 `PLAN-<NNNN>/<type>/<module>-<brief>`。
2. plan 编号在 main 上「取 max+1 → 立即 reservation commit」防撞号。
3. plan 文档 + requirement + 代码同支，一次 merge 进 main。
4. development 继续 git worktree 隔离。
5. 规则口径在 `GIT_WORKFLOW.MD` / `PLAN.md` / 根 `AGENTS.md` / `INDEX.md` 四处一致。

### 2.3 验收条件

- [ ] `GIT_WORKFLOW.MD` 全文不再出现「共享 plan 分支」，§1/§2/§3/§5 按 per-plan 模型重写
- [ ] `GIT_WORKFLOW.MD` §1.3 分支命名含 `PLAN-<NNNN>/` 前缀；§1.4 对应关系改为「1 plan = 1 分支」
- [ ] `GIT_WORKFLOW.MD` §2.4 创建流程包含「checkout 回 main 再 worktree add」步骤
- [ ] `PLAN.md` §1 编号规则含「main 上 reservation commit」；§2.1/§2.2 Git 动作与 GIT_WORKFLOW.MD 口径一致
- [ ] 根 `AGENTS.md` 职责一/职责三无「共享 plan 分支」残留
- [ ] `INDEX.md` §1 表 GIT_WORKFLOW.MD 主题描述更新
- [ ] 交叉引用无失效链接（`git grep -n "共享 plan 分支"` 命中 0）

## 3. 技术方案摘要

纯文档/规则改动，无代码实现。核心是统一四处规则文件的「per-plan 分支」口径，并把编号分配协议（reservation commit）与 worktree 同分支时序（checkout 回 main 再开 worktree）写清楚。完整决策见 plan 文档 §5.1。

### 影响范围

- **后端**：无
- **前端**：无
- **数据库**：无
- **API**：无
- **文档**：`docs/rules/GIT_WORKFLOW.MD`、`docs/rules/PLAN.md`、根 `AGENTS.md`、`docs/rules/INDEX.md`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0209_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 纯文档改动，按 `GIT_WORKFLOW.MD` §5.2「纯文档修改」可直接在主目录执行，无需 worktree。
- 落地时先收尾存量 `plan` 分支（见 plan §8 风险 1），再切换 per-plan 模型。
- 本 requirement 自身走新协议：`PLAN-0288/docs/git-workflow-per-plan` 分支承载文档，reservation 在 main 上 commit。
