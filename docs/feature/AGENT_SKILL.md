# Agent Skill（技能管理与绑定）

## 1. 功能设计

### 1.1 目标

- 提供统一的技能库（Skill Library）管理能力，支持创建、更新、下线与检索。
- 提供 Agent 与 Skill 的绑定能力，基于 `Agent.skills` 维护启用技能列表。
- 采用“seed 主导 + DB 运行时消费”模式：`app/data/seed/skills/*.md` 是 seed 技能的事实来源（bootstrap 导入 + 前端「检测 Skills」增量同步），`docs/skill/*.md` 只作文档、不再进库。
- 采用“元数据先行 + 正文按需加载”的渐进式加载策略，降低列表与路由链路负载。

### 1.2 数据结构

当前核心模型位于 `app/backend/apps/agents/src/schemas/`：

| 集合 | Schema 文件 | 说明 |
|------|-------------|------|
| `agent_skills` | `agent-skill.schema.ts` | 技能主表（name/slug/description/category/tags/projectId/status/metadata/content/promptTemplateRef/builtinForAllBots/deployToExecutor/activationTags 等） |
| `agents` | `agent.schema.ts` | Agent 主表中的 `skills: string[]` 维护已启用 skillId |

`agent_skills` 的状态语义：

- `active`：正式可用，默认可推荐。
- `candidate`：待审核（HR 提炼候选，审核通过→active、驳回→deprecated）。
- `experimental`：实验能力（旧发布态，可推荐但优先级通常低于 active）。
- `deprecated`：已弃用，不建议新绑定或推荐。
- `disabled`：禁用下线（旧发布态，不参与推荐与新绑定）。

项目归属：

- `projectId`：空/缺省 = **全局 skill**（所有 Agent 可用）；有值 = **项目专属 skill**（仅归属该项目的场景使用）。

内置与部署属性（系统属性：只进 DB、右区编辑；seed 文件从 frontmatter 顶层下沉到 `metadata` 子对象，解析器 `metadata` 读取并剥离）：

- `builtinForAllBots`（全员 bot 默认内置）：seed 导入与界面创建 bot 时自动把该 skill 绑定并加入 `defaultActiveSkillIds`（含专属助理）。在 UI 中由 `false → true` 时立即回填现存全部 bot；`true → false` 不自动解绑（避免误删人工绑定，需到「Agent 绑定」Tab 手动解绑）。
- `deployToExecutor`（部署到执行 Agent）：Rock 部署绑定了该 skill 的 bot 时，把该 skill 安装到执行器 skill 目录（dsh `~/.dsh/skills`、codex `~/.codex/skills`、opencode `~/.config/opencode/skills`）。云端通过 `GET /v1/bots/:agentBotId/deploy-skills` 暴露清单。
- `category`：仅用于筛选/排序/memo 文本展示，无注入/激活语义；前端已隐藏（编辑不再回写，避免把未知值覆盖为 `general`），后端字段保留。

标签与激活标签（PLAN-0293 起分离，不再混存在 `tags`）：

- `tags`：只存**普通标签**（用于列表/目录展示与筛选、seed 检测比对）。
- `activationTags`：独立字段，只存**激活标签** `{level}:{label}:{rule}`（`rule ∈ must/no/enable`），运行时按任务上下文 tags 逐层匹配决定是否注入正文；系统属性、不进 md frontmatter。

目标演进（文档配置 + DB + Redis）：

- `metadata`：用于技能识别、路由和列表展示的轻量元数据（frontmatter 映射 + 非标准顶层字段折叠）。
- `content`：技能正文（Markdown），仅在命中技能执行时按需加载。
- `contentHash`/`contentUpdatedAt`：用于缓存失效与版本对齐。

### 1.3 核心逻辑

1. Skill 管理：通过 `/skills` 完成技能增删改查与筛选。
2. seed 检测与同步：`GET /skills/docs/changes` 扫描 `app/data/seed/skills/*.md`（`SKILL_DOCS_DIR` 可覆盖），按 `slug` 与库内记录比对 `content`/元数据/两个属性，返回新增与变更清单；`POST /skills/docs/sync { slugs? }` 只同步选中项（insert/update/skip），不做删除同步。前端「检测 Skills」按钮 → 变更确认弹窗 → 同步。
3. 绑定管理：通过 `/skills/assign` 维护 `Agent.skills`，支持绑定与解绑（`enabled=false`）。
4. 全员内置：`POST /agents` 创建 bot 时自动绑定所有 `builtinForAllBots=true`（且未 disabled）的 skill；seed 导入（`seedTeamBots`）与 migration 回填同口径。
5. 部署到执行 Agent：云端 `GET /v1/bots/:agentBotId/deploy-skills` 返回该 bot 绑定的 `deployToExecutor=true` skill（含完整 markdown），Rock 部署时消费。
6. 渐进式加载（按需激活）：
   - 列表/路由阶段只读取 skill 元数据（name/description/metadata/status/tags）。
   - 执行阶段先注入 skill 摘要，再根据任务上下文触发 `shouldActivateSkillContent`。
    - 命中激活条件时才读取 `content` 注入 prompt，并受 `SKILL_CONTENT_MAX_INJECT_LENGTH` 截断保护。
    - 若 Skill 配置了 `promptTemplateRef: { scene, role }`，运行时优先解析 PromptTemplate：解析成功则替换 `skill.content`，解析失败则回退原 `skill.content`。
    - content 加载失败时仅告警，不阻断任务执行（fail-open）。
   - 当前内置场景映射：
     - 会议执行与异常：`meeting-resilience`
     - 场景化激活：由 skill 的激活标签 `activationTags`（`{level}:{label}:{rule}`，`rule ∈ must/no/enable`）与任务上下文 tags 逐层匹配，**不依赖 `category`**
     - 通用运行时基线：`agent-runtime-baseline`
     - Before-Step 强制动作模板：`forced-action-template`
7. 缓存策略：
    - Redis 缓存索引元数据（高频、轻量）。
    - Redis 按 `contentHash` 缓存正文（按需、可失效）。

---

## 2. 相关文档

### 规划文档 (docs/plan/)

| 文件 | 说明 |
|------|------|
| `AGENT_SKILL_MANAGER_PLAN.md` | Agent Skill Manager 初始实现计划（已归档） |
| `AGENT_SKILL_BIND_DUPKEY_FIX_PLAN.md` | Agent 技能绑定唯一索引冲突修复计划 |
| `AGENT_SKILL_DB_REDIS_PROGRESSIVE_LOADING_PLAN.md` | Skill 正文 DB 内嵌与 Redis 渐进式加载实施计划 |
| `AGENT_SKILL_PROJECT_FEATURE_GROUNDING_PLAN.md` | 项目功能认知 Skill（feature 文档优先）落地计划 |
| `SKILL_BINDING_CHECKBOX_SELECT_ALL_PLAN.md` | Skill 详情页 Agent 绑定勾选化与全选交互优化计划 |
| [SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN.md](../plan/SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN.md) | seed 检测同步 + 隐藏类别 + 全员内置/部署执行器属性 + bot 部署清单端点 |

### 开发总结 (docs/development/)

| 文件 | 说明 |
|------|------|
| `AGENT_SKILL_MANAGER_PLAN.md` | Skills 管理能力、建议流与文档同步开发总结 |

### 技术文档 (docs/technical/, docs/api/)

| 文件 | 说明 |
|------|------|
| `technical/AGENT_SKILL_DB_REDIS_PROGRESSIVE_LOADING_DESIGN.md` | Skill 元数据/正文分层与 DB+Redis 技术设计 |
| `technical/AGENT_SKILL_PROGRESSIVE_LOADING_RUNTIME_DESIGN.md` | Skill 渐进式加载运行时路由、冲突处理与可观测设计 |
| `api/AGENTS_API.md` | Skills API 现状与渐进式加载接口契约 |

---

## 3. 相关代码文件

### 后端 Skills 模块 (app/backend/apps/agents/src/modules/skills/)

| 文件 | 功能 |
|------|------|
| `skill.module.ts` | Skills 模块装配 |
| `skill.controller.ts` | Skill CRUD、绑定、seed 检测（`GET /skills/docs/changes`）与按需同步接口 |
| `skill.service.ts` | 技能库、绑定、检测/同步核心逻辑、全员内置回填 |
| `skill-doc-loader.service.ts` | seed skill 扫描（`app/data/seed/skills`）与 frontmatter/content 解析、`buildSkillSeedDoc()` 共享映射 |
| `../agents/agent.service.ts` | Agent 执行消息构建；Skill 摘要注入与按需 content 激活 |

### 领域 Schema (app/backend/apps/agents/src/schemas/)

| 文件 | 功能 |
|------|------|
| `agent-skill.schema.ts` | Skill 主表结构与索引（含 `promptTemplateRef`） |
| `agent.schema.ts`（shared） | Agent 主表中的 `skills` 字段 |

### 前端 Skills 页面 (frontend/src/)

| 文件 | 功能 |
|------|------|
| `pages/Skills.tsx` | Skills 列表筛选、seed 检测与同步弹窗、详情抽屉编辑、Agent 绑定 Tab、内置/部署属性勾选 |
| `services/skillService.ts` | Skills 相关 API 封装 |

前端交互约定（2026-03 更新）：

- Skill 列表项默认信息降噪（描述限高 + 渐隐），通过「查看详情」进入右侧抽屉。
- 右侧抽屉分为「详情 / Agent 绑定」两个 Tab，详情支持直接保存。
- 详情 Tab 在 `content` 上方提供 Prompt 模板绑定选择器（scene/role 联动、预览、清除）；绑定后 `content` 字段进入 fallback 语义提示态。
- 「Agent 绑定」Tab 采用 Agent 列表勾选模式，支持单项勾选、当前可见列表全选/取消全选，并按差异批量提交绑定与解绑（解绑复用 `/skills/assign` 且 `enabled=false`）。
- 状态展示中文文案，筛选项使用中文显示（传参仍保持后端枚举值）。
- `category` 已从前端隐藏（表单 / 列表列 / 筛选 / 排序全部移除），保存不再提交该字段（2026-12-08，见 PLAN-0287）。
- 右上角「检测 Skills」→ 变更确认弹窗（默认全选、展示新增/更新与变更字段）→ 同步选中项；无变更时提示「已是最新」（2026-12-08，见 PLAN-0287）。
- 创建/编辑表单提供「全员 bot 默认内置」「部署到执行 Agent」两个复选框，各带解释文案。
- 编辑抽屉「编辑」Tab 与「新增 Skill」向导第二步重构为「左文档 + 右系统属性」两区；左区文档支持「全文 / 正文」双模式切换（全文 = 单个 md 编辑器含 frontmatter；正文 = 正文 md + 格式化信息 name/description/普通标签/metadata JSON），右区集中编辑项目/状态/内置/部署 + 激活标签编辑器（2026-12-10，见 PLAN-0293）。
- 普通标签与激活标签拆分编辑：普通标签逗号分隔输入，激活标签用结构化编辑器（层级/关键词/规则）维护；保存后 `tags` 只余普通标签、`activationTags` 独立持久化，系统属性（项目/状态/内置/部署）只进右区、不进 md frontmatter（2026-12-10，见 PLAN-0293）。
- 正文模式接入 `@uiw/react-md-editor`（纯编辑 `preview="edit"` 带工具栏）；全文模式保持等宽 textarea 并修复「只显示正文」问题（`metadata.rawMd` 缺失时重建 frontmatter）；任务描述编辑后续复用同一编辑器（本次未实现，2026-12-10，见 PLAN-0293 §10 / REQ-0217）。
- 激活标签并入「开发者属性」编辑区（`DeveloperFlagsEditor`），并展示激活标签说明文案（同内置/部署复选框的说明样式）；正文↔全文切换双向同步结构化字段（2026-12-10，见 PLAN-0293 §10 / REQ-0217）。

---

## 4. 需求追溯

| Plan | Requirement | Development | Fix |
|------|------------|-------------|-----|
| [SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN](../plan/SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN.md) | [REQ-0207 Skill 管理优化（seed 检测同步 + 隐藏类别 + 内置/部署属性）](../requirement/REQ-0207_SKILL_SEED_DETECT_AND_FLAGS.md) | [开发记录](../development/REQ-0207_DEVELOPMENT.md) | — |
| [AGENT_SKILL_PROJECT_FEATURE_GROUNDING_PLAN](../plan/AGENT_SKILL_PROJECT_FEATURE_GROUNDING_PLAN.md) | [REQ-0021 项目功能认知 Skill](../requirement/REQ-0021_PROJECT_FEATURE_GROUNDING.md) | [待创建](../development/REQ-0021_DEVELOPMENT.md) | — |
| [SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN](../plan/SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN.md) | [REQ-0022 Skill 生命周期重建](../requirement/REQ-0022_SKILL_LIFECYCLE.md) | [开发记录](../development/REQ-0022_DEVELOPMENT.md) | — |
| [SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN](../plan/SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN.md) | [REQ-0093 Skill 解析端点](../requirement/REQ-0093_SKILL_PARSE_ENDPOINT.md) | [待创建](../development/REQ-0093_DEVELOPMENT.md) | — |
| [SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN](../plan/SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN.md) | [REQ-0094 Skill 字段收敛](../requirement/REQ-0094_SKILL_FIELD_CONVERGENCE.md) | [待创建](../development/REQ-0094_DEVELOPMENT.md) | — |
| [SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN](../plan/SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN.md) | [REQ-0095 Skill 创建体验重构](../requirement/REQ-0095_SKILL_CREATE_EXPERIENCE.md) | [待创建](../development/REQ-0095_DEVELOPMENT.md) | — |
| [SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN](../plan/SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN.md) | [REQ-0096 Skill 页 UI 规范化](../requirement/REQ-0096_SKILL_UI_COMPLIANCE.md) | [待创建](../development/REQ-0096_DEVELOPMENT.md) | — |
| [SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN](../plan/SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN.md) | [REQ-0097 Skill 生命周期 UI](../requirement/REQ-0097_SKILL_LIFECYCLE_UI.md) | [待创建](../development/REQ-0097_DEVELOPMENT.md) | — |
| [SKILL_MD_EDITOR_PLAN](../plan/SKILL_MD_EDITOR_PLAN.md) | [REQ-0216 Skill 编辑体验重构](../requirement/REQ-0216_SKILL_MD_EDITOR.md) | [待创建](../development/REQ-0216_DEVELOPMENT.md) | — |
| [SKILL_MD_EDITOR_PLAN](../plan/SKILL_MD_EDITOR_PLAN.md) | [REQ-0217 Skill 编辑器增强（全文 bug 修复 + 接入 @uiw/react-md-editor）](../requirement/REQ-0217_SKILL_MD_EDITOR_INTEGRATION.md) | [开发记录](../development/REQ-0217_DEVELOPMENT.md) | — |
| — | — | — | [2026-07-09-agent-skill-injection-truncation](../fix/2026-07-09-agent-skill-injection-truncation.md) |
