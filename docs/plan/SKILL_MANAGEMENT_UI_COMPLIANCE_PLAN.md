# Plan: Skill 管理页 UI 规范合规与体验优化

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | 智能体管理（Skill 管理） |
| 需求管理 ID | REQ-0093 ~ REQ-0097 |
| 所属项目 | Seagull |
| OpenCode Session | — |
| 状态 | draft |
| 优先级 | critical |
| 创建日期 | 2026-11-19 |

## 2. 背景

以 `docs/rules/UI.md` 为标准，对「智能体管理 → Skill 管理」页面（`app/frontend/src/pages/Skills.tsx`，1026 行）做了逐条审计，发现 4 处硬违规（P0）与多处置要体验问题（P1）。同时，经与用户讨论，确认核心产品诉求与决策：

1. **字段收敛（前端 + 后端一起）**：早期设计的无作用字段从前端表单移除，并**后端 schema + MCP 工具一并下线**。
2. **解析式新增（后端解析，四数据源）**：新增改为「两步向导 + 左右分栏」，数据源支持「本地文件 / 文件 url / prompt 库 / 直接编辑」四种。
3. **status 默认 `active`**（创建即启用）。
4. **文件导入支持三种来源**：本地选文件、`filePath`、`url`。

> 关联旧计划：[SKILL_MANAGEMENT_FRONTEND_OPTIMIZATION_PLAN.md](./SKILL_MANAGEMENT_FRONTEND_OPTIMIZATION_PLAN.md)（未套用当前模板，内容偏旧，本文档在其基础上做合规收敛 + 体验重构）。

### 2.1 字段收敛依据（证据驱动）

后端运行时（`agent-executor.service.ts`）实际消费的 skill 字段：

| 字段 | 运行时作用 | 证据 |
|------|-----------|------|
| `id` / `name` / `description` / `category` / `tags` | 注入 `EnabledAgentSkillContext` | `agent-executor.service.ts:2456-2463` |
| `content` | 注入 prompt 正文 | `:2233-2260` |
| `promptTemplateRef` | prompt 解析覆盖 | `:2235-2244` |
| `status` | 门控：仅加载 `active`/`experimental` | `:2453`、`:2527` |
| `tags` | skill 匹配 | `:2534` |

**收敛/下线字段**（仅存储、无运行时作用）：`sourceType`、`sourceUrl`、`repoId`、`provider`、`version`、`confidenceScore`、`usageCount`、`discoveredBy`、`lastVerifiedAt`。

> 保留内部字段：`contentHash`/`contentSize`/`contentUpdatedAt`/`metadataUpdatedAt`（Redis 缓存 + 时间戳）与 `metadata`（信息性）。

### 2.2 解析式新增依据

- 后端已有成熟的 frontmatter 解析器：[`skill-doc-loader.service.ts`](app/backend/apps/agents/src/modules/skills/skill-doc-loader.service.ts)（`splitFrontmatter` + `parseYamlLike` + `toLoadedSkillDoc`），已在「同步文档到 DB」流程使用。
- skill 文件 frontmatter 约定（见 `docs/skill/*.md`）：顶层 `name`/`description`；嵌套 `metadata`（`author`/`version`/`language`/`applies_to`/`tags`/`capabilities`/`risk_level` 等）。
- 文件里**没有** `category` 与 `status`，需用户补充；`version` 位于 `metadata.version`（现有解析器只读顶层 `version`，需修正）。

### 2.3 创建交互设计（两步向导 + 左右分栏）

**第一步：选数据编辑方式（四选一）**

| 数据源 | 说明 | 解析来源 |
|--------|------|----------|
| 本地文件 | `<input type=file>` + FileReader 读文本 | frontmatter |
| 文件 url | 后端 `fetch` 拉取（SSRF 防护） | frontmatter |
| prompt 库 | 复用 prompt registry，选 `scene + role` 取已发布模板内容 | scene/role 元信息 |
| 直接编辑 | 空白左栏手动输入 | 手动 |

**第二步：编辑（左右分栏）**

- **左栏 = 文档编辑**：content 正文（Markdown），支持实时编辑；本地文件/url 导入时预填去 frontmatter 的正文。
- **右栏 = 字段编辑**：`name` / `description` / `category` / `tags` / `status`（默认 active）；**右栏字段从左栏内容解析**（有 frontmatter 时自动回填；prompt 库/直接编辑时手动或从 scene/role 推导）。

**prompt 库来源语义**：选择 `scene + role` 后，取该已发布模板内容填入左栏（**快照复制**，之后不随模板更新）；**不写 `promptTemplateRef`**（运行时绑定与本导入解耦）。

**源 hash 统一埋点（本地文件 / 文件 url / prompt 库）**：三类导入来源在创建时统一记录 `metadata.importedFrom = { source: 'file'|'url'|'prompt', path?|url?|scene?|role?, sourceHash, importedAt }`，其中 `sourceHash` 为导入内容（文件内容 / url 响应体 / 模板 content）的 sha256。**本次仅埋数据，不实现「检测更新」**（对比 hash 发现漂移为后续 backlog）；「直接编辑」来源不记录。

## 3. 目标

1. **（核心）字段收敛**：前端表单精简 + 后端 schema + MCP 工具下线死字段。
2. **（核心）解析式新增**：两步向导 + 左右分栏；后端 `POST /skills/parse`；四数据源（本地文件 / 文件 url / prompt 库 / 直接编辑）；status 默认 active。
3. 消除 UI.md 硬违规（confirm/alert、硬编码色值、枚举不对齐、状态语义色缺失）。
4. 列表形态收敛为「表格 + 排序 + 时间字段」，补齐四态/错误反馈/空态引导，复用统一 `ui/*` 组件。
5. 讨论项 A–G 中确认部分纳入范围（见 §8）。

## 4. 执行步骤

> 按「核心体验 > 合规 > 结构」排序；步骤 1/2 为用户核心诉求。

1. [ ] **字段收敛（前端 + 后端）**：
   - 前端：`SkillFormModal`（新增）与 `SkillDetailDrawer`（编辑）表单收敛为 `name`/`description`/`category`/`tags`/`status`/`content` + 折叠 `metadata`/`promptTemplateRef` 高级区；移除 `sourceType`/`sourceUrl`/`provider`/`version`/`confidenceScore`/`discoveredBy`。
   - 后端：`agent-skill.schema.ts` 下线死字段并调整唯一索引（`slug+provider+version` → `slug` 唯一，移除 `repoId` 索引）；同步清理 `skill.service.ts`（create/update/upsert）、`skill-doc-loader.service.ts`（`LoadedSkillDoc` + 解析）、`skill-synthesis.service.ts`、`skill.controller.ts`（DTO/query）。
   - MCP 工具：`agent-skill-tool-handler.service.ts` 与 `builtin-tool-catalog.ts` 移除死字段的读写与参数 schema。
   - 前端类型/服务：`types/index.ts`（`Skill` 类型）、`skillService.ts`（create/update payload）同步精简。
2. [ ] **解析式新增（两步向导 + 分栏 + 四数据源）**：
   - 新增后端 `POST /skills/parse`，接受 `{ content? | filePath? | url? }`（三选一，后端校验），复用 `SkillDocLoaderService` 解析，返回 `name`/`description`/`tags`/`content`/`metadata`/`category`（推断提示）/`sourceHash` 等；`filePath` 限定 workspace/skill 目录（防路径穿越）、`url` 做 SSRF 防护（协议白名单/内网拦截/超时/大小上限）；修正 `version` 读取 `metadata.version`。前端 create 时把 `source`/`path|url|scene|role` + `sourceHash` 写入 `metadata.importedFrom`。
   - 前端新建入口改「两步向导」：第一步四选一（本地文件 / 文件 url / prompt 库 / 直接编辑）；第二步左右分栏（左=文档编辑、右=字段编辑，右栏从左栏解析）。
   - prompt 库来源复用 `promptRegistryService`（`listTemplateFilters` → `listTemplates`/`getTemplateById`），快照 content + 记录源 hash 到 `metadata.importedFrom`（不写 `promptTemplateRef`）；右栏字段（name/description/category/tags）暂由用户手动填。
3. [ ] **P0 交互合规修复**：删除确认改 `ConfirmDialog(variant="danger")`；移除所有 `alert` 改内联错误/轻量 toast；补 `candidate` 枚举 + 中文标签 + 语义色（active=绿 / experimental=黄 / deprecated=灰 / disabled=红 / candidate=信息蓝）。
4. [ ] **语义色与统一组件落地**：整页硬编码色替换为语义 token；`input/select/textarea/button` 复用 `ui/*`。
5. [ ] **列表形态重构**：卡片 → 表格（名称 / 分类 / 状态 / 归属 Agent / 更新时间），补**排序**；行内操作收敛（查看/编辑/删除 ≤ 3）；补时间字段与 `aria-label`。
6. [ ] **（讨论项）生命周期 UI + 状态完整**：详情抽屉补「通过/驳回/弃用」动作（按权限 gate，默认 status=active 后降为低频入口）；各 mutation 补 `onError`；错误态补重试；空态补引导。
7. [ ] **测试与可访问性**：交互测试（四数据源解析、分栏回填、抽屉保存、删除确认、异常提示）；焦点管理、ESC、`aria-label`。

## 5. Requirement 拆解

> 已登记 5 条 requirement（REQ-0093 ~ REQ-0097），见 `docs/requirement/INDEX.md`。

| 编号 | 优先级 | 需求简述 | 文档 | 状态 |
|------|--------|----------|------|------|
| REQ-0093 | P0 | 后端 `/skills/parse`（content/filePath/url + 安全防护 + `metadata.version` 修正 + sourceHash） | [REQ-0093](../requirement/REQ-0093_SKILL_PARSE_ENDPOINT.md) | draft |
| REQ-0094 | P0 | 字段收敛：前端表单 + 后端 schema + MCP 工具下线死字段 + 唯一索引迁移 | [REQ-0094](../requirement/REQ-0094_SKILL_FIELD_CONVERGENCE.md) | draft |
| REQ-0095 | P0 | 创建体验重构：两步向导（四数据源）+ 左右分栏 + prompt 库快照 + 源 hash 埋点 | [REQ-0095](../requirement/REQ-0095_SKILL_CREATE_EXPERIENCE.md) | draft |
| REQ-0096 | P1 | Skill 页 UI 规范化（交互合规 + 语义色/组件 + 列表表格化排序 + 四态；执行时重审计） | [REQ-0096](../requirement/REQ-0096_SKILL_UI_COMPLIANCE.md) | draft |
| REQ-0097 | P1 | Skill 生命周期 UI（审核/弃用 + 分身份权限 gate + 系统操作日志审计） | [REQ-0097](../requirement/REQ-0097_SKILL_LIFECYCLE_UI.md) | draft |

## 6. 关键影响点

- **后端**：
  - 新增 `POST /skills/parse`（复用 `SkillDocLoaderService`；filePath 路径校验 + url SSRF 防护）。
  - schema 迁移：`agent-skill.schema.ts` 下线死字段 + 唯一索引调整（`slug+provider+version` → `slug`）。
  - `skill.service.ts` / `skill-doc-loader.service.ts` / `skill-synthesis.service.ts` / `skill.controller.ts` 清理死字段。
  - MCP 工具：`agent-skill-tool-handler.service.ts` + `builtin-tool-catalog.ts` 移除死字段读写与参数 schema。
- **前端页面**：`app/frontend/src/pages/Skills.tsx`
- **前端服务**：`app/frontend/src/services/skillService.ts`（新增 `parseSkillDoc`，精简 payload，补 `onError`）；`promptRegistryService.ts`（prompt 库数据源复用）
- **前端类型**：`app/frontend/src/types/index.ts`
- **前端组件**：复用 `app/frontend/src/components/ui/*`；复用 `PromptTemplateRefPicker` 逻辑
- **数据库**：schema 字段下线 + 索引变更（需迁移脚本 + 历史数据兼容）
- **测试**：解析、创建/编辑、保存流程交互测试；后端 schema/MCP 回归测试

## 7. 风险与依赖

- **唯一索引迁移**：`slug+provider+version` 唯一 → `slug` 唯一，若历史存在同 `slug` 不同 `provider/version` 的记录会冲突，需迁移脚本去重/改名，先探测再改。
- **MCP 工具兼容**：下线死字段会改变 `agent-skill-tool-handler` 的参数契约，需同步更新调用方（如 Skill Master MCP 的 prompt/调用链）。
- **url 导入 SSRF**：后端 fetch 外部 url 需严格防护（协议白名单、内网/回环 IP 拦截、超时、响应体大小上限）。
- **filePath 导入路径穿越**：限定在 workspace 根 / skill 目录内，拒绝绝对越界路径与符号链接。
- **prompt 库来源语义（已定）**：快照复制（content 拷入、不随模板更新），记录源 hash 到 `metadata.importedFrom` 用于后续对比更新；`promptTemplateRef` 运行时绑定与本导入解耦。
- **解析一致**：修正 `metadata.version` 读取会影响 syncDocs 行为，需回归；prompt 模板无 frontmatter，右栏字段需靠 scene/role 推导或手动补。
- 死字段下线是破坏性 schema 变更，需先盘点存量数据与所有读写点，再分阶段（先前端收敛 → 后端读兼容 → 下线写 → 迁移索引）。

## 8. 备注

**已拍板决策**：

| 决策点 | 结论 |
|--------|------|
| 解析位置 | 后端 `POST /skills/parse`（单一真相源） |
| status 默认值 | `active`（创建即启用） |
| 文件导入 | 本地选文件 + `filePath` + `url` 三种 |
| 死字段下线 | 前端 + 后端 schema + MCP 工具一起 |
| 创建交互 | 两步向导：① 四数据源 ② 左右分栏编辑 |
| prompt 库导入语义 | 快照复制（不随模板更新）+ 记录源 hash 到 `metadata.importedFrom` |
| prompt 库右栏字段 | 暂由用户手动填（不自动推导） |
| 源 hash 记录范围 | 三类导入来源统一记录 `metadata.importedFrom` |
| 检测更新 | 本次不实现，仅埋 hash 数据（后续 backlog） |

**讨论项（A–G 处置）**：

| 项 | 议题 | 处置 |
|----|------|------|
| A | Skill 生命周期 UI（candidate 审核/弃用） | 已设计（UI 文档 §6.3）：人类员工均可审核、agent bot 仅 HR 总监经 skill 工具审核（工具暂不建）；审计写系统操作日志 |
| B | Agent 绑定交互升级（搜索多选/过滤） | backlog，绑定列表加搜索/过滤 |
| C | 文档同步结果展示 | 纳入步骤 3 alert 替换，改结果面板 |
| D | 搜索/筛选/排序增强 + category 枚举收敛 | 排序纳入步骤 5；category 枚举收敛待后端决策 |
| E | metadata 结构化编辑 | backlog（metadata 折叠 + JSON 校验高亮） |
| F | 术语统一（Skill/技能） | 待定，全站术语对齐 |
| G | 详情抽屉字段分层 | 纳入步骤 1 |

**待继续讨论的细节**：用户补充中。
