# Git 工作流规范

本文档定义项目的 Git 分支策略、Worktree 隔离开发流程、分支收尾规范和安全红线。

Commit Message 格式和提交前检查清单见 `AGENTS.md` 的 Git Commit 协议部分，本文档不重复。

---

## 1. 分支策略

### 1.1 主分支保护

- `main`（或 `master`）是唯一的长期分支，始终保持可部署状态
- **禁止在 main 上直接开发**，除非用户明确要求
- 所有功能开发、修复均在 plan 分支 / fix 分支上进行（见 §1.2 / §1.4）

### 1.2 Plan 分支（per-plan）

- 每个 plan 一条独立分支 `PLAN-<NNNN>/<type>/<module>-<brief>`：plan 文档 + requirement + 代码同支，一次 merge 进 main。
- **编号分配**（plan 与 requirement）分两条路径：
  - **优先**：seagull 编号工具 `builtin.work.number.reserve`（`{ kind: 'plan'|'requirement', count?, init? }`，按调用方绑定项目原子分配，跨 workspace 唯一）。
    - **每次调用都带 `init`**：先读对应 `_INDEX.md` 当前 max，再 `reserve({ kind, init: <max> })`。`init` 只在计数器还是初始态（字段缺失/为 0）时生效——把计数器回填到 max、从 `max+1` 起分配；计数器已写入非零值时忽略 `init`（幂等安全，不误重置）。
    - **不要先不带 `init` 调一次**：一旦不带 `init` 调过，计数器就从缺失/0 变 1，之后再补 `init` 也不会生效，计数器与 `_INDEX.md` 永久脱节，只能人工回填 DB。
    - **检测到脱节**（返回编号明显小于 `_INDEX.md` max，如返回 `PLAN-0001` 而 `_INDEX.md` 已到 `PLAN-0294`）：本次回退 `_INDEX.md` max+1 分配，并在 plan/requirement 文档标注「编号计数器需人工回填（`planSeq`/`reqSeq` = <max>）」，不要采用脱节的 reserve 结果。
  - **回退**（无 seagull 工具时）：plan 在 `main` 读 `docs/plan/_INDEX.md` 取 `max+1`，**立即登记一行（状态 draft）并 commit 到 main**（`docs(plan): reserve PLAN-<NNNN> <title>`）；requirement 读 `docs/requirement/_INDEX.md` 取 `max+1` 在 plan 分支本地登记。回退路径 best-effort，可能撞号，merge / review 时兜底去重。回退的 reservation commit 属「纯文档编号登记」，豁免「禁止在 main 上直接开发」红线。
- plan / requirement 阶段：切到 `PLAN-<NNNN>/...` 分支工作，输出 plan + requirement 文档，commit 到该分支。
- development 阶段：主工作目录 checkout 回 `main`（释放 plan 分支），再对 plan 分支 `git worktree add`，在 worktree 中开发。
- 收尾：plan 分支一次 merge 回 `main`（同时带入文档 + 代码），更新 `_INDEX.md` 状态与 feature 追溯表。
- **未完成不 merge**：plan 分支只有 development 完成、验收（测试）通过后才 merge 回 main；未完成/未验收的 plan 分支禁止 merge 回 main（否则 main 上出现「任务引用文档缺失」的状态）。
- **development / fix 从 Plan 分支起手**：执行 agent 开工先切到 task description 里写明的 Plan 分支（worktree），从该分支读 plan / requirement 文档；禁止从 main 起手找文档（merge 前 main 没有该 plan 的文档正文）。

### 1.3 Feature Branch 命名规范

```
PLAN-<NNNN>/<type>/<module>-<brief-description>
```

| 字段 | 说明 | 示例 |
|------|------|------|
| `PLAN-<NNNN>` | plan 全局编号（`docs/plan/_INDEX.md` 分配） | `PLAN-0288` |
| `type` | 分支类型 | `feat` / `fix` / `refactor` / `docs` / `chore` |
| `module` | 所属模块（与 feature 文档对齐） | `agent-skill` / `orchestration` / `meeting` |
| `brief-description` | 2-4 个词的简述，kebab-case | `batch-import` / `sse-push-optimize` |

### 示例

```
PLAN-0288/feat/agent-skill-batch-import
PLAN-0288/fix/orchestration-sse-timeout
PLAN-0288/refactor/meeting-context-split
PLAN-0288/docs/requirement-template-update
```

> 不归属任何 plan 的 `fix` 保持 `fix/<module>-<brief>`（见 §1.4）。

### 1.4 分支与 Requirement 的对应

- **1 个 plan = 1 条分支**：plan 内的 1~3 个 requirement 都在该 plan 分支上开发，一次 merge 进 main；requirement 仍是「验收单元」，分支按「plan 单元」划分。
- 分支名中的 `<module>-<brief>` 应与 plan / requirement 文件名语义对齐。
- 分支创建后，在 plan 文档「基本信息」记录分支名。
- `fix`：不归属 plan → `fix/<module>-<brief>`；修复某 plan 引入的问题 → `PLAN-<NNNN>/fix/<module>-<brief>`。
- `enhance`：不新建 plan，直接在已有 `PLAN-<NNNN>/...` 分支上增补 plan + 新增 requirement。

---

## 2. Git Worktree 隔离开发

### 2.1 为什么用 Worktree

在 AI 辅助开发中，plan session 和 develop session 使用不同模型，需要物理隔离：

- **Plan Session**（主工作目录，`PLAN-<NNNN>/...` 分支）：讨论设计、输出 plan/requirement，commit 到该 plan 分支
- **Develop Session**（worktree，同一 `PLAN-<NNNN>/...` 分支）：在隔离目录中执行开发，不干扰主工作目录的状态
- 同一分支不能同时挂两个 worktree：plan 文档 commit 后需 `git checkout main` 释放 plan 分支，再 `git worktree add`（见 §2.4）

### 2.2 Worktree 目录约定

首选位置：项目根目录下的 `.worktrees/`

```
<project-root>/
  ├── .worktrees/          ← worktree 存放目录（必须被 gitignore）
  │   ├── PLAN-0288-feat-agent-skill-batch-import/
  │   └── PLAN-0288-fix-orchestration-sse-timeout/
  └── ...（主工作目录）
```

### 2.3 安全前置检查

创建 worktree **之前**，必须验证 `.worktrees/` 已被 gitignore：

```bash
# 验证目录被 gitignore
git check-ignore .worktrees/

# 如果没有输出（未被忽略），先添加到 .gitignore
echo ".worktrees/" >> .gitignore
git add .gitignore && git commit -m "chore: add .worktrees to gitignore"
```

**铁律：不得在未被 gitignore 的目录中创建 worktree，否则会污染 git status。**

### 2.4 Worktree 创建流程

```bash
# 1. 确认在项目根目录，且主目录已 checkout 回 main（释放 plan 分支）
cd "$(git rev-parse --show-toplevel)"
git checkout main

# 2. 为已存在的 plan 分支创建 worktree（plan 分支已在 plan 阶段创建，勿用 -b 新建）
BRANCH="PLAN-0288/feat/agent-skill-batch-import"
git worktree add ".worktrees/${BRANCH//\//-}" "$BRANCH"

# 3. 进入 worktree 安装依赖
cd ".worktrees/${BRANCH##*/}"
# Node.js 项目
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
pnpm install

# 4. 运行测试验证基线
pnpm test  # 或对应测试命令
```

如果基线测试不通过，报告失败并询问用户是否继续，**不自行决定**。

### 2.5 Worktree 使用规则

| 规则 | 说明 |
|------|------|
| 一个 worktree 对应一条 plan 分支（或 fix 分支） | 不在同一个 worktree 中混合多个功能 |
| develop session 在 worktree 中执行 | 所有代码修改、commit 都在 worktree 目录中 |
| review session 可在主目录或 worktree 中 | review 时通过 `git diff` 或 `git log` 查看变更 |
| worktree 中不执行 merge | merge 操作回到主工作目录执行 |

---

## 3. 分支收尾流程

当 develop + review 完成后，按以下标准化流程收尾：

### 3.1 四个选项（固定不变）

完成 requirement 的开发和 review 后，向用户提供以下选项：

1. **Merge 到主分支** — 本地 merge
2. **Push 并创建 PR** — 推送到远端，创建 Pull Request
3. **保留分支** — 不做操作，后续继续
4. **丢弃工作** — 删除分支和 worktree（需用户确认）

### 3.2 Option 1：本地 Merge

```bash
# 1. 回到主工作目录
cd "$(git rev-parse --show-toplevel)"

# 2. 切到主分支，拉取最新
git checkout main
git pull origin main

# 3. Merge plan 分支（同时带入 plan 文档 + requirement + 代码）
git merge PLAN-0288/feat/agent-skill-batch-import

# 4. 验证测试通过
pnpm test

# 5. 测试通过后，删除 plan 分支
git branch -d PLAN-0288/feat/agent-skill-batch-import

# 6. 清理 worktree
git worktree remove .worktrees/PLAN-0288-feat-agent-skill-batch-import
```

**测试不通过则不得完成 merge。**

### 3.3 Option 2：Push 并创建 PR

```bash
# 1. 在 worktree 中推送
git push -u origin PLAN-0288/feat/agent-skill-batch-import

# 2. 创建 PR
gh pr create --title "feat(agent-skill): batch import" --body "..."

# 3. 清理 worktree（PR 创建后可选）
cd "$(git rev-parse --show-toplevel)"
git worktree remove .worktrees/PLAN-0288-feat-agent-skill-batch-import
```

### 3.4 Option 4：丢弃工作

```bash
# 必须用户明确确认后才执行
cd "$(git rev-parse --show-toplevel)"
git worktree remove --force .worktrees/PLAN-0288-feat-agent-skill-batch-import
git branch -D PLAN-0288/feat/agent-skill-batch-import
```

---

## 4. 安全红线

| 红线 | 说明 |
|------|------|
| **不在 main 上直接开发** | 除非用户明确要求 |
| **不 force-push** | 除非用户明确要求，且不得 force-push 到 main |
| **测试不过不 merge** | merge 前必须验证测试通过 |
| **未完成 plan 不 merge** | 只有 development 完成、验收（测试）通过后才 merge 回 main |
| **executor 从 Plan 分支起手** | development / fix 必须基于 Plan 分支读文档，禁止从 main 起手找文档（merge 前 main 无该 plan 文档正文） |
| **丢弃工作需确认** | 删除分支/worktree 前必须获得用户明确确认 |
| **Worktree 目录必须被 gitignore** | 创建前验证，未忽略则先添加 |
| **不提交敏感信息** | .env、API Keys、密码、私钥等 |
| **精确 git add** | 优先 `git add <具体文件>` 而非 `git add .`，避免误提交 |

---

## 5. 与开发流程的集成

### 5.1 完整周期

```
编号分配
  │  优先：number.reserve({kind:'plan', init:<_INDEX max>}) → PLAN-<NNNN>
  │  回退：main 读 _INDEX.md max+1 → 登记一行（draft）→ commit 到 main
  ▼
建 plan 分支 (主工作目录)
  │  git checkout -b PLAN-<NNNN>/<type>/<module>-<brief>（从含 reservation 的 main）
  ▼
Plan Session (主工作目录, plan 分支)
  │  拆 requirement：优先 number.reserve({kind:'requirement', init:<_INDEX max>})，回退 _INDEX.md max+1
  │  输出 plan + requirement，commit 到 plan 分支；_INDEX.md 状态 draft → approved
  ▼
Develop Session (worktree 中, 同一 plan 分支)
  │  主目录 git checkout main；git worktree add .worktrees/<brief> PLAN-<NNNN>/...
  │  按 requirement 执行开发，commit 到 plan 分支
  ▼
Review Session (主工作目录, main 分支)
  │  review worktree 中的代码（git diff / git log）
  │  通过 → merge plan 分支 → main（一次带入文档 + 代码）+ 清理 worktree
  │  不通过 → 回到 develop session 修复
  ▼
收尾
  │  更新 requirement 状态 → done；_INDEX.md 状态 → done
  │  更新 feature 追溯表
```

### 5.2 Worktree 使用时机

| 场景 | 是否使用 Worktree |
|------|-------------------|
| 常规 requirement 开发 | 推荐使用 |
| 纯文档修改 | 不需要，直接在主目录 |
| 紧急 hotfix | 可选，视复杂度 |
| 多个 plan 并行 | 每个 plan 一个 worktree |

### 5.3 commit 关联到文档（追溯）

每个环节的 commit 必须回填到对应文档，保证「文档 ↔ commit」双向可追溯：

| 环节 | 记录到哪 | 记录内容 |
|---|---|---|
| plan / requirement 创建提交 | plan / requirement 文档「基本信息」的「关联 Commit」字段 | `<hash> <subject>` |
| development 代码提交 | development 文档「Commit 记录」表 | 每个代码 commit 的 `<hash> <subject>` + 一句话说明 |
| fix 提交 | fix 文档「基本信息」的「关联 Commit」字段 | `<hash> <subject>` |

- commit 后回填：`git log -1 --oneline`（或 `git rev-parse --short HEAD`）取 `<hash> <subject>`。
- 一个 requirement 可能有多个代码 commit，development 文档按提交顺序列全。

---

## 6. .gitattributes 规范

项目根目录应配置 `.gitattributes` 确保跨平台一致性：

```gitattributes
# 文本文件强制 LF 换行
*.ts text eol=lf
*.tsx text eol=lf
*.js text eol=lf
*.jsx text eol=lf
*.json text eol=lf
*.md text eol=lf
*.yml text eol=lf
*.yaml text eol=lf
*.css text eol=lf
*.html text eol=lf
*.sh text eol=lf

# 显式标记二进制文件
*.png binary
*.jpg binary
*.jpeg binary
*.gif binary
*.ico binary
*.woff binary
*.woff2 binary
*.ttf binary
*.eot binary
```

---

## 7. .gitignore 基础规范

孵化项目的 `.gitignore` 应至少包含：

```gitignore
# 依赖
node_modules/

# 构建产物
dist/
build/

# 环境配置
.env
.env.local
.env.*.local

# Worktree
.worktrees/

# IDE
.idea/
.vscode/
*.swp
*.swo

# OS
.DS_Store
Thumbs.db

# 日志
*.log
logs/
```
