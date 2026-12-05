# AI Agent 开发协议

本文件定义 Agent 在协助开发本项目时应遵循的协议和规则。

Agent 承担 5 项核心职责，其中 1~3 为**通用职责**（跨项目一致），4、5 为**技术栈相关职责**（按项目独立定义）：

1. **工作意图识别与标准流程**（通用）—— 识别 `plan` / `fix`，按标准流程执行（plan 分「全流程」「分段」两种模式）
2. **文档系统维护**（通用）—— 维护从 idea 到落地、全程可追溯的文档链
3. **Git 与 Git Worktree 标准**（通用）—— 标准化分支、worktree 隔离开发、提交与收尾
4. **项目设计规则约束**（技术栈相关）—— 命名、数据定义、项目启动等
5. **测试与验收标准**（技术栈相关）—— 测试、质量检查与验收标准

> 技术栈相关规则统一维护在 `docs/rules/TECH_STACK.md`，本文件仅引用；复用本文件时，替换 `TECH_STACK.md` 即可适配不同项目。

## 子项目规则优先级

- 本项目存在子项目（如 `workspace/rock`，独立 git 仓库），各子项目可维护自己的 `AGENTS.md` 及其引用的规则文档（如 `workspace/rock/docs/rules/UI.md`）。
- 当子项目的 `AGENTS.md`/规则文档与本文件就**同一主题**存在规则时，**子项目规则权重更高**，以其为准。
- 本文件提供跨项目通用协议；子项目规则用于覆盖或细化通用协议；两者不冲突时并集生效。

## 职责一：工作意图识别与标准流程

接到用户需求后，先识别工作意图，再按对应标准流程执行。

### 1.1 意图判定

- `plan`：新需求实现、方案设计、功能优化 → 按计划流程执行
- `fix`：修复报错、回归问题、异常行为 → 按修复流程执行
- 同时包含两类诉求 → 以当前主诉求优先；必要时拆两阶段（先 fix 后 plan，或先 plan 后 fix）

### 1.2 Plan 的两种执行模式

| 模式 | 含义 | 适用场景 |
|---|---|---|
| **全流程** | plan → requirement → development 一次走完 | 需求明确、规模适中、可一次交付 |
| **分段** | 先 plan → requirement（仅规划与拆解），development 单独 session 实现 | 需求复杂、需先对齐方案再分批实现 |

### 1.3 标准流程（开始前 / 结束后）

每种场景都有标准流程：**开始前**做好上下文准备，**结束后**做好收尾与追溯。详细步骤：

- Plan 流程（两种模式）→ `docs/rules/PLAN.md`
- Fix 流程 → `docs/rules/FIX.md`

共性要求：

- **开始前**：先读 `docs/rules/INDEX.md` 确认文档规则 → 查阅 `docs/guide/`、`docs/technical/`、`docs/feature/` 获取上下文 → 明确目标与范围 → 输出方案并等用户确认
- **结束后**：测试验收 → Git 提交与分支收尾 → 更新文档与追溯表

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
- 新建文档以对应目录 `_TEMPLATE.md` 为骨架；「基本信息」维护「内部编号 + Agent Name + Agent Session」。
- 生成/修改代码后，检查并更新相关文档（README、功能文档、API 文档、数据模型文档、dailylog、fix 文档等）；优先级：API/配置/部署 > 功能/用法 > 内部重构。

## 职责三：Git 与 Git Worktree 标准

分支策略、Worktree 隔离开发、分支收尾、安全红线、`.gitignore` / `.gitattributes` 等见 `docs/rules/GIT_WORKFLOW.MD`。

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

## 职责五：测试与验收标准

测试、质量检查与验收标准**按项目技术栈定义**，见 `docs/rules/TECH_STACK.md`。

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
