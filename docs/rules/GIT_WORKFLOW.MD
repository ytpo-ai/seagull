# Git 工作流规范

本文档定义分支策略、Worktree 隔离开发、分支收尾与安全红线。

Commit Message 规范见 `AGENTS.md` 职责三「Git 与 Git Worktree 标准」，本文档不重复。

## 1. 分支策略

### 1.1 主分支保护

- `main` 是唯一长期分支，始终保持可部署状态。
- **禁止在 main 上直接开发**（除非用户明确要求）。

### 1.2 Plan 分支（per-plan）

- **1 plan = 1 分支**：`PLAN-<NNNN>/<type>/<module>-<brief>`，plan 文档 + requirement + 代码同支，一次 merge 回 main。
- **编号分配**（plan / requirement）两条路径：
  - 优先 `builtin.work.number.reserve`（流程钩子，**调用方式与参数见 `seagull-bot-rd-worker` skill**）。
  - 回退：plan 在 main 读 `docs/plan/_INDEX.md` max+1 登记并 commit；requirement 读 `docs/requirement/_INDEX.md` max+1 本地登记（best-effort，merge 兜底去重）。
- **未完成不 merge**：plan 分支只有 development 完成、验收通过后才 merge 回 main。
- **development / fix 从 Plan 分支起手**：开工先 worktree 到 task description 写明的 Plan 分支读文档，禁止从 main 找文档（merge 前 main 无该 plan 文档正文）。

### 1.3 分支命名

```
PLAN-<NNNN>/<type>/<module>-<brief>
```

- `type`：`feat` / `fix` / `refactor` / `docs` / `chore`
- `module`：所属模块，与 feature 文档对齐
- `brief`：kebab-case 简述

### 1.4 分支与 Requirement 的对应

- **1 plan = 1 分支**：plan 内 1~3 个 requirement 都在该分支开发，requirement 仍是「验收单元」。
- `fix`：不归属 plan → `fix/<module>-<brief>`；修某 plan 引入 → `PLAN-<NNNN>/fix/<module>-<brief>`。
- `enhance`：不新建分支，直接在已有 `PLAN-<NNNN>/...` 分支增补。

## 2. Git Worktree 隔离开发

- Plan Session（主目录 plan 分支）写文档；Develop Session（worktree 同一 plan 分支）开发，物理隔离、互不干扰。
- worktree 目录固定为项目根 `.worktrees/`，**创建前必须 `git check-ignore` 确认已被 gitignore**。
- 创建流程（主目录先 `git checkout main` 释放 plan 分支）：

```bash
git checkout main
git worktree add ".worktrees/<plan分支名>" "<PLAN-<NNNN>/...>"
```

在 worktree 中只开发、不执行 merge。

## 3. 分支收尾

develop + review 完成后，向用户提供四选项：

1. **本地 merge**：`git checkout main` → `git merge <plan分支>` → 测试通过 → 删分支、清理 worktree。
2. **Push + PR**：推送分支并创建 PR。
3. **保留分支**：后续继续。
4. **丢弃工作**：删分支 + worktree（**需用户明确确认**）。

**测试不通过不得 merge。**

## 4. 安全红线

| 红线 | 说明 |
|---|---|
| 不在 main 直接开发 | 除非用户明确要求 |
| 不 force-push | 且不得 force-push 到 main |
| 测试不过不 merge | merge 前必须验证测试通过 |
| 未完成 plan 不 merge | development 完成 + 验收通过后才 merge |
| executor 从 Plan 分支起手 | 禁止从 main 找文档 |
| 丢弃工作需确认 | 删分支 / worktree 前必须用户确认 |
| worktree 目录 gitignore | 创建前验证 |
| 精确 git add | 优先 `git add <具体文件>`；不提交敏感信息 |

> `.gitattributes` / `.gitignore` 规范已移入 skill `git-ignore-attributes`，需要时按需读取。

## 5. 与开发流程集成

1. **编号分配**：优先 `builtin.work.number.reserve`（用法见 skill），回退 `_INDEX.md` max+1 登记。
2. **建 plan 分支**：从含 reservation 的 main `git checkout -b PLAN-<NNNN>/...`。
3. **Plan Session**（主目录 plan 分支）：拆 requirement（优先 number.reserve，回退 `_INDEX.md`）、输出 plan + requirement 文档并 commit。
4. **Develop Session**（worktree）：主目录 checkout main → worktree add plan 分支 → 开发 → 落盘 development + dailylog → 统一 commit（代码 + 文档）。
5. **Review / 收尾**：review worktree 代码，通过则 merge plan 分支（一次带入文档 + 代码）+ 清理 worktree。
6. **验收**：研发项目负责人核验 → requirement `in-review` → `done`，plan 下全 done 则 plan `in-review`。
