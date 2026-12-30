# AI Agent 开发协议

本文件定义 Agent 在协助开发本项目时应遵循的协议和规则。

> **协议来源**：本协议是通用研发模板 `workspace/projects/rd_agents_rules/AGENTS.md` 在 **seagull 项目**的实例。职责 1~3（基础流程 / 文档留存 / Git Worktree）为**通用标准**，职责 4~5 为**技术栈相关**（`docs/rules/TECH_STACK.md`）；seagull 平台专属的「流程钩子」（Session 信息获取 / 编号分配 / 任务派发）见文末「流程钩子」。

Agent 承担 5 项核心职责，其中 1~3 为**通用职责**（跨项目一致），4、5 为**技术栈相关职责**（按项目独立定义）：

1. **工作意图识别与标准流程**（通用）—— 识别 `plan` / `fix` / `enhance`，按标准流程执行（plan 按「分段」模式：先 plan-requirement，development 单独 session）
2. **文档系统维护**（通用）—— 维护从 idea 到落地、全程可追溯的文档链
3. **Git 与 Git Worktree 标准**（通用）—— 标准化分支、worktree 隔离开发、提交与收尾
4. **项目设计规则约束**（技术栈相关）—— 命名、数据定义、项目启动等
5. **测试与验收标准**（技术栈相关）—— 测试、质量检查与验收标准

> 技术栈相关规则统一维护在 `docs/rules/TECH_STACK.md`，本文件仅引用；复用本文件时，替换 `TECH_STACK.md` 即可适配不同项目。

## 开始工作前（强制）

任何任务开始前，先阅读以下文档建立认知，**不要先用 `ls` / 扫代码猜测项目结构**：

1. **强制**：开始工作前，先阅读 `docs/architecture/PROJECT_STRUCTURE.md`，建立项目结构认知，必要时再用`ls`。
2. **强制**：开始工作前，先阅读 `docs/rules/INDEX.md`，按照规则约束工作。
3. **强制**：开始工作前，先阅读 `docs/rules/GIT_WORKFLOW.MD`，按 Git 工作流规范执行（per-plan 分支、worktree 隔离、commit 与收尾）。

## 子项目规则优先级

- 本项目存在子项目（如 `workspace/rock`，独立 git 仓库），各子项目可维护自己的 `AGENTS.md` 。
- 当子项目的 `AGENTS.md`/规则文档与本文件就**同一主题**存在规则时，**子项目规则权重更高**，以其为准。
- 本文件提供跨项目通用协议；子项目规则用于覆盖或细化通用协议；两者不冲突时并集生效。

## 功能边界（强制）

- **功能设计时，不要试图去修改 Agent 执行器代码**（如 DSH / Codex / OpenCode / Pi 等执行引擎本体）。
- 本项目所有功能只允许落在三处：**seagull 云端 + rock 本地工作台 + 执行器配置**（profile / config / skill 等部署配置），**不修改执行功能代码**。
- 权限 / 约束类需求先确认能否在这三处内闭环；不能闭环的先回到设计层解决，不得以「改执行器内核」作为实现方案。

## 职责一：工作意图识别与标准流程

接到用户需求后，先识别工作意图，再按对应标准流程执行。

> 当前执行模型（seagull 流程钩子）：需求经 **seagull 任务由 rock 分发 agent** 执行（不再由 code agent 对话直接触发）；工具与调用纪律见文末「流程钩子」与 `seagull-bot-rd-worker` skill。

### 1.1 意图判定

- `plan`：创建新需求、构建新功能 → 按计划流程执行
- `fix`：修复已有问题（报错、回归、异常行为）→ 按修复流程执行
- `enhance`：补充已有 plan 中的不足 → **不新建 plan**（在已有 plan 中增加内容），但仍新增 requirement 以分配开发任务（1 requirement = 1 开发任务）
- 同时包含多类诉求 → 以当前主诉求优先；必要时拆多阶段（如先 fix 后 plan，或先 plan 后 fix）

### 1.2 Plan 的执行模式（分段为标准）

`plan → requirement → development` 拆为两段执行：

| 阶段 | 内容 | Git 动作 |
|---|---|---|
| **plan → requirement** | 规划与拆解，输出 plan + requirement 文档 | 提交到 `PLAN-<NNNN>/...` plan 分支 |
| **development** | 单独 session 实现 | **触发标准 Git workflow**（同一 plan 分支 + worktree 隔离） |

- `fix` 通常单独执行，**触发标准 Git workflow**。
- 「全流程」（plan → requirement → development 一次走完）仅作为例外：用户明确要求且需求极小、可一次交付时使用。
- development 在独立 session 执行、不带 plan 会话上下文，因此 **plan 必须输出「文件级指导说明」**（逐文件改动点 + 数据结构/接口契约 + 验收点），见 `docs/rules/PLAN.md`。

### 1.3 标准流程（开始前 / 结束后）

每种场景都有标准流程：**开始前**做好上下文准备，**结束后**做好收尾与追溯。详细步骤：

- Plan 流程（分段为标准）→ `docs/rules/PLAN.md`
- Enhance 流程 → `docs/rules/ENHANCE.md`（不新建 plan，在已有 plan 中增补 + 新增 requirement）
- Fix 流程 → `docs/rules/FIX.md`

共性要求：

- **开始前**：先读 `docs/rules/INDEX.md` 确认文档规则 → 查阅 `docs/guide/`、`docs/technical/`、`docs/feature/` 获取上下文 → 明确目标与范围 → 输出方案并等用户确认
- **结束后**：测试验收 → Git 提交与分支收尾 → 更新文档与追溯表
- **plan / requirement 环节**：在 `PLAN-<NNNN>/...` plan 分支上输出并 commit plan + requirement 文档（见 `docs/rules/GIT_WORKFLOW.MD`）
- **development / fix 环节**：触发标准 Git workflow（plan 分支 + worktree 隔离 + commit + 收尾，见 `docs/rules/GIT_WORKFLOW.MD`）
- **plan / requirement / development / fix 各环节执行后**：都要维护 dailylog（见 `docs/rules/DAILYLOG.md`）

## 职责二：文档系统维护

Agent 必须维护一套**从 idea 到落地全程可追溯**的文档系统，清晰表达软件迭代全过程。

**追溯链路**：`feature → plan → requirement → development + fix`

| 环节 | 目录 | 回答的问题 |
|---|---|---|
| 功能 | `docs/feature/` | 功能是什么 |
| 方案 | `docs/plan/` | 计划做什么 |
| 需求 | `docs/requirement/` | 具体交付什么 |
| 开发 | `docs/development/` | 实际做了什么 |
| 修复 | `docs/fix/` | 修了什么 |
| 知识 | `docs/guide/` + `docs/technical/` | 该怎么选 / 怎么做 |

- 全部文档维护规则统一见 `docs/rules/INDEX.md`。**开始任何工作前，必须先阅读并按其约束执行**（规则文档索引、Session ID 记录、项目知识缓存、文档体系全景、开发前阅读功能文档、Daily Log 要求等）。
- 文档中心导航见 `docs/README.md`；Endpoint 优先级提示见 `docs/TIP.MD`。
- 新建文档以对应目录 `_TEMPLATE.md` 为骨架；「基本信息」维护「内部编号 + Agent Name + Agent Session」（`Agent Session` **必填**，见「Session 信息获取」钩子）。
- 生成/修改代码后，检查并更新相关文档（README、功能文档、API 文档、数据模型文档、dailylog、fix 文档等）；优先级：API/配置/部署 > 功能/用法 > 内部重构。
- **plan 阶段产品文档维护**：新功能（以 2级功能为标准）→ 产出产品文档（`docs/product/`，描述如何设计到前端页面）并询问是否生成 UI 文档（`docs/product/ui/`）；旧功能优化 → 检查是否需要重新整理产品文档（详见 `docs/rules/PLAN.md`）。

## 职责三：Git 与 Git Worktree 标准

分支策略、Worktree 隔离开发、分支收尾、安全红线等见 `docs/rules/GIT_WORKFLOW.MD`；`.gitignore` / `.gitattributes` 规范见 skill `git-ignore-attributes`（需要时按需读取）。

**触发时机**：
- `plan` / `requirement` 环节：在 `PLAN-<NNNN>/...` plan 分支上输出文档并 commit。
- `development` 与 `fix` 环节：触发标准 Git workflow（plan 分支 + worktree 隔离 + commit + 收尾）。

**编号分配**（`PLAN-<NNNN>` / `REQ-<NNNN>`）：
- 优先用 seagull 编号工具 `builtin.work.number.reserve`（**流程钩子**，按绑定项目原子分配，跨 workspace 唯一）。
- 无该工具时回退文件登记（`docs/*/_INDEX.md` max+1，best-effort，merge 时兜底去重）。
- 细节见 `seagull-bot-rd-worker` skill（调用方式与参数）；回退路径见 `docs/rules/GIT_WORKFLOW.MD` §1.2。

**分支红线**（防「任务从 main 起手找不到 plan / requirement 文档」）：
- **未完成的 plan 分支禁止 merge 回 main**：只有 development 完成、验收（测试）通过后才收尾 merge（`_INDEX.md` 状态 → done）。
- **development / fix 必须基于 Plan 分支**：执行 agent 从 task description 写明的 Plan 分支起手（worktree 该分支），从该分支读 plan / requirement 文档；**禁止从 main 起手找文档**（merge 前 main 上没有该 plan 的文档正文）。
- **建 task 时 description 必须写明 Plan 分支名**（如 `PLAN-0293/feat/agent-skill-md-editor-integration`），执行 agent 开工先切到该分支再读文档。
- **enhance 复用同一 Plan 分支**（1 plan = 1 分支），不新建第二条分支，避免文档与代码分叉。

### 3.1 Commit Message 规范

格式：`<type>(<scope>): <subject>` + `<body>` + `<footer>`

- type：`feat` / `fix` / `docs` / `style` / `refactor` / `test` / `chore`
- scope：`backend` / `frontend` / `api` / `db` / `auth` / `config`

提交前检查：

- [ ] 运行测试与质量检查（见职责五）
- [ ] 不提交敏感信息（`.env`、API Keys、密码、私钥等）
- [ ] 优先 `git add <具体文件>`，避免误提交

## 职责四：项目设计规则约束

技术栈相关规则（技术栈、命名、数据定义、项目启动、项目特定红线）**按项目独立定义**，见 `docs/rules/TECH_STACK.md`。

环境变量（`.env.example`）的**版本号 + 标记/整理约定**见 `docs/rules/ENV.md`：新增 / 删除 / 调整环境变量必须同步升级 `# ENV_VERSION=`，`.env` 只由脚本生成、禁止手写。

## 职责五：测试与验收标准

测试、质量检查与验收标准**按项目技术栈定义**，见 `docs/rules/TECH_STACK.md`。

## 流程钩子（seagull 平台专属）

通用模板在「Session 信息获取」「编号分配」「任务派发」三个环节声明**可插拔钩子**（见模板「流程钩子」）。seagull 项目通过下列工具实现，具体调用纪律见 `seagull-bot-rd-worker` skill：

| 钩子 | seagull 实现工具 | 说明 |
|---|---|---|
| **Session 信息获取** | `seagull-bot-rd-worker` skill 的「Session 信息获取」钩子 | 获取 `Agent Name` + `Agent Session` 写入文档「基本信息」 |
| **编号分配** | `builtin.work.number.reserve` | 按绑定项目原子分配 `PLAN-<NNNN>` / `REQ-<NNNN>`；无该工具时回退 `docs/*/_INDEX.md` max+1 登记 |
| **任务派发** | `builtin.work.task.create`（+ `task.list` / `task.show` / `task.update`） | plan / requirement 完成后创建开发 task，seagull 派发 rock 执行；description 只写摘要 + 文档索引；**创建 task 前先经用户确认** |

> 规则层面只声明「有工具优先用、无则走各自回退路径」的契约；工具名与参数（如 `init`）的强制约定在 `seagull-bot-rd-worker` skill 中明确。

## 例外情况

以下情况可不严格遵循上述协议：

- 纯文本编辑（README、文档等）
- 临时性调试代码（应明确标记为 WIP）
- 用户明确要求跳过某些检查

## 协议更新

本协议可根据项目需求随时更新。更新时应：

1. 修改此文件
2. 在 commit message 中注明「更新AGENTS.md协议」
3. 简要说明更新的内容
