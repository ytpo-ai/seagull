# Enhance 增强规范

`enhance` 用于**补充已有 plan 中的不足**：不新建 plan，在已有 plan 文档中增补内容，并新增 requirement 分配开发任务（1 requirement = 1 开发任务）。

## 1. 意图判定

| 意图 | 判定 | 处理 |
|------|------|------|
| 创建新功能 / 新需求 | `plan` | 新建 plan + 拆解 requirement（见 `PLAN.md`） |
| 补充已有 plan 的不足 | `enhance` | 在已有 plan 增补 + 新增 requirement（本文档） |
| 修复已有问题（报错、回归、异常） | `fix` | 走修复流程（见 `FIX.md`） |

## 2. 标准流程（复用 PLAN.md，分段执行）

enhance 复用 `PLAN.md` 的流程，差异仅在**不新建 plan、不重新分配 PLAN 编号**，直接在已有 plan 上增补 + 新增 requirement。

**开始前**：
1. 读取 `docs/rules/INDEX.md`，确认文档维护规则
2. 定位已有 plan 文档（`docs/plan/`），明确要增补的内容与范围
3. 查阅 `docs/guide/`、`docs/technical/` 获取技术上下文
4. 明确询问用户增补方案，仅在用户同意后继续

**执行中**（enhance → requirement 段）：
5. 在已有 plan 文档中增补内容（保留原 PLAN 编号，不新建 plan 文档）
6. 新增 requirement：优先用 seagull 编号工具 `builtin.work.number.reserve`（**流程钩子**，参数见 `seagull-bot-rd-worker` skill）分配 `REQ-<NNNN>`，无工具回退 `_INDEX.md` max+1；创建 `docs/requirement/REQ-<NNNN>_*.md`
7. 在对应 feature 追溯表登记新 requirement
8. 维护 dailylog（enhance 环节执行后）
9. **任务派发（流程钩子）**：落盘 requirement 并 commit 后，**先把将创建的任务摘要（`title` / `description` / `assignee` / `groupSlug` / `skills` 等）呈现给用户并等待用户明确确认**；用户确认后，优先用 `builtin.work.task.create` 创建开发任务（**用户未确认前不得提交建任务**）；**无该工具时**，LLM 输出「开发任务执行 Prompt」（如「请参考相关文档要求，执行 REQ-<NNNN> 需求开发」）。分段到此为止；development 单独 session 执行，触发标准 Git workflow（见 `GIT_WORKFLOW.MD` §2）

**结束后**（development 完成后）：
10. 测试验收（见 `TECH_STACK.md`）
11. 更新 feature 追溯表与 requirement 状态（`_INDEX.md` 状态 → done）
12. 维护 dailylog（development 环节执行后）
13. 统一 commit（代码 + 文档一次提交）+ 分支收尾（见 `GIT_WORKFLOW.MD` §3）

## 3. Git 动作

- **复用同一 plan 分支**：enhance 不新建第二条分支（1 plan = 1 分支），在已有 `PLAN-<NNNN>/...` 分支上增补，避免文档与代码分叉（见 `GIT_WORKFLOW.MD` §1.4）。
- development 阶段：主目录 checkout 回目标分支后，对同一 plan 分支 `git worktree add`，在 worktree 中开发。

## 4. 文档要求

- [ ] 在已有 plan 文档中增补（保留原 PLAN 编号，不新建 plan 文档）
- [ ] 新增 requirement 文档（`REQ-<NNNN>_<BRIEF>.md`，全局唯一编号）
- [ ] requirement 文档「基本信息」记录 `Agent Session`（必填，见「Session 信息获取」钩子）
- [ ] 在对应 feature 追溯表登记新 requirement

## 5. 约束执行检查点

- [ ] 是否确认是「补充已有 plan」而非「新功能（plan）」或「修 bug（fix）」？
- [ ] 是否复用同一 plan 分支（未新建第二条分支）？
- [ ] 是否已在已有 plan 文档中增补内容（保留原 PLAN 编号）？
- [ ] 是否已新增 requirement 并登记到 feature 追溯表？
- [ ] 是否已维护 dailylog？
- [ ] 创建开发任务前是否先经用户确认？
