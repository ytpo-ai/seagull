# Plan: GIT_WORKFLOW_PER_PLAN_BRANCH

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0288 |
| 所属 Feature | —（规则 / 流程规范，非产品功能） |
| 所属项目 | Seagull（根仓库文档体系；`workspace/rock` 子项目规则随根规则联动，见 §8） |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 优先级 | high |
| 创建日期 | 2026-12-08 |

## 2. 背景

当前 `docs/rules/GIT_WORKFLOW.MD` §1.2 采用「共享 `plan` 分支」模型：plan / requirement 文档提交到共享 `plan` 分支，development 从 `plan` 分支切出 feature 分支。这套模型带来三个问题：

1. **文档与代码分叉**：plan 文档落在 `plan` 分支、代码落在 `feat/*` 分支，收尾需「plan 分支文档 + feature 分支代码」两次 merge；plan 文档与实现代码不在同一分支/PR，追溯断裂。
2. **并行 plan 互相干扰**：所有 plan 文档堆在同一个 `plan` 分支，并行 plan 的文档变更交织，回滚与审阅困难。
3. **编号撞号风险**：`docs/plan/_INDEX.md` 的编号分配没有「占用」机制，plan 分支合并前其它 plan 可能取到同一编号。

现状佐证：`feat/agent-skill-seed-detect`（PLAN-0287 的开发分支）已在用 per-plan 的 feature 分支，但规则文档仍停留在共享 `plan` 分支模型，规范与实操不一致，需统一。

## 3. 目标

将 Git 工作流从「共享 `plan` 分支」升级为「per-plan 分支」：

1. 每个 plan 一条独立分支 `PLAN-<NNNN>/<type>/<module>-<brief>`，plan 文档 + requirement + 代码同支，一次 merge 进 main。
2. plan 编号在 main 上「取 max+1 → 立即 reservation commit」防撞号。
3. development 继续 git worktree 隔离。
4. 同步更新所有引用「共享 plan 分支」的规则文档（`GIT_WORKFLOW.MD` / `PLAN.md` / 根 `AGENTS.md` / `INDEX.md`）。

## 4. 执行步骤

1. [ ] 重写 `docs/rules/GIT_WORKFLOW.MD` 分支模型（§1 分支策略 / §2 worktree / §3 收尾 / §5 集成）
2. [ ] 更新 `docs/rules/PLAN.md`（§1 编号规则 / §2.1 执行模式 / §2.2 标准流程）
3. [ ] 更新根 `AGENTS.md`（职责一 §1.2/§1.3、职责三触发时机）
4. [ ] 微调 `docs/rules/INDEX.md` §1 的 GIT_WORKFLOW.MD 描述
5. [ ] 核对存量 `plan` 分支是否已收尾；校验规则文档间交叉引用无失效链接

## 5. 文件级实施指导

### 5.1 分支模型（决策已定）

| 决策项 | 取值 |
|---|---|
| 分支命名 | `PLAN-<NNNN>/<type>/<module>-<brief>`（保留现有 `<type>/<module>-<brief>`，仅加 `PLAN-<NNNN>/` 前缀命名空间） |
| `<type>` | 沿用 `feat` / `fix` / `refactor` / `docs` / `chore` |
| 编号分配 | 在 main 读 `docs/plan/_INDEX.md` 取 `max+1` → **立即登记一行（状态 draft）并 commit 到 main**（reservation commit），防并行撞号 |
| 分支承载 | 1 plan = 1 分支；plan 文档 + 1~3 个 requirement + 全部代码同支，一次 merge 进 main |
| development 隔离 | 继续 git worktree；plan 文档 commit 后主目录 checkout 回 main，再对 plan 分支 `git worktree add` |

**完整周期（新）**：

```
阶段 0 编号分配（main）
  │  读 _INDEX.md max+1 → PLAN-<NNNN>
  │  登记一行（draft）→ commit 到 main：docs(plan): reserve PLAN-<NNNN> <title>
  ▼
阶段 1 建 plan 分支
  │  git checkout -b PLAN-<NNNN>/<type>/<module>-<brief>（从含 reservation 的最新 main）
  ▼
阶段 2 plan → requirement（主工作目录，plan 分支）
  │  写 plan + requirement 文档，commit；_INDEX.md 该行状态 draft → approved
  ▼
阶段 3 development（worktree，plan 分支）
  │  主目录 git checkout main（释放 plan 分支）
  │  git worktree add .worktrees/<brief> PLAN-<NNNN>/...
  │  在 worktree 开发 + commit
  ▼
阶段 4 收尾（主工作目录，main）
  │  merge PLAN-<NNNN>/... → main（一次带入文档 + 代码）
  │  _INDEX.md 状态 approved → done；删分支 + worktree
```

**fix / enhance 归属**：

- `enhance`：不新建 plan，在已有 plan 分支 `PLAN-<NNNN>/...` 上增补 plan + 新增 requirement。
- `fix`：独立触发。不归属某 plan → `fix/<module>-<brief>`（沿用现有）；修复某 plan 引入的问题 → `PLAN-<NNNN>/fix/<module>-<brief>`。

**关键边界**：

1. **同分支不能同时挂两个 worktree**：plan 阶段在主目录 checkout plan 分支写文档后，必须 checkout 回 main，才能给 plan 分支开 worktree 做 development。
2. **reservation 只登记编号行（draft）**：plan 分支从「含 reservation 的最新 main」创建，天然继承该行；后续只在同一行改状态，merge 时无冲突。
3. **reservation commit 豁免「禁止在 main 上直接开发」**：它是纯 `_INDEX.md` 编号登记（文档类，非开发），在规则中显式豁免。
4. **并行**：main 上 reservation commit 串行排队即可防撞号；多个 plan 的 development 可并行（各自 worktree 不同分支）。

### 5.2 文件改动点

| 文件（修改） | 改动要点 | 验收点 |
|---|---|---|
| `docs/rules/GIT_WORKFLOW.MD` | §1.2「Plan 分支」整节替换为「per-plan 分支 + 编号 reservation」；§1.3 分支命名加 `PLAN-<NNNN>/` 前缀；§1.4「1 requirement = 1 feature branch」改为「1 plan = 1 分支（含其下 1~3 个 requirement）」；§2.1 原因/§2.4 创建流程/§5.1 周期图按新模型重写（增加「checkout 回 main 再 worktree add」）；§3 收尾改为「merge plan 分支 → main」 | 全文不再出现「共享 plan 分支」；周期图与 §4 执行步骤一致 |
| `docs/rules/PLAN.md` | §1 全局编号规则增加「main 上 reservation commit」步骤；§2.1 执行模式表 Git 动作列改为「提交到 `PLAN-<NNNN>/...` plan 分支」「plan 分支 + worktree（同分支）」；§2.2 标准流程 step 2/10/12/14 相应调整 | 与 GIT_WORKFLOW.MD 口径一致 |
| `AGENTS.md`（根） | 职责一 §1.2 表 + §1.3 共性要求 + 职责三触发时机中的「共享 `plan` 分支」统一改为「per-plan 分支」 | 全文无「共享 plan 分支」残留 |
| `docs/rules/INDEX.md` | §1 表 GIT_WORKFLOW.MD 主题描述微调为「分支（per-plan）/提交/协作规范」 | 链接与主题描述一致 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0209 | Git 工作流 per-plan 分支改造（重写 GIT_WORKFLOW.MD + PLAN.md + AGENTS.md + INDEX.md） | [REQ-0209_GIT_PER_PLAN_BRANCH.md](../requirement/REQ-0209_GIT_PER_PLAN_BRANCH.md) | done |

> 说明：本 plan 是纯文档/规则改动，4 个文件必须同批修改才保持一致，属「一条链路」，故不拆多 requirement（1 plan → 1 req）。

## 7. 关键影响点

- **文档**：`GIT_WORKFLOW.MD` / `PLAN.md` / 根 `AGENTS.md` / `INDEX.md` 四处规则口径统一。
- **流程**：plan → requirement → development 各阶段的 Git 动作与分支收尾方式变更。
- **无代码 / 无数据库 / 无 API 改动**。

## 8. 风险与依赖

1. **存量 `plan` 分支收尾**：当前 `plan` 分支（共享文档分支）可能仍有未合并的 plan/requirement 文档，需先确认并收尾（merge 或废弃），再全面切换到 per-plan 模型，避免旧文档悬空。
2. **存量 feature 分支不强制改名**：`feat/agent-skill-seed-detect` 等存量分支保持现状；仅新 plan 走 `PLAN-<NNNN>/...` 命名。
3. **跨仓库**：`workspace/rock` 子项目有自己的 `AGENTS.md` 与分支规范；本改动只改 seagull 根仓库文档，不触碰 rock 仓库。若希望 rock 仓库同步 per-plan 规范，需另立 plan。
4. **依赖 PLAN-A（身份稳定化）中「bot 工号」决策**：无直接依赖，PLAN-A/B 可并行推进。

## 9. 备注

- 编号 reservation 协议对 PLAN-B 自身同样适用：PLAN-0288 编号在 main 上登记并 reservation commit，随后建 `PLAN-0288/docs/git-workflow-per-plan` 分支承载本 plan 文档（落地时按用户确认执行）。
