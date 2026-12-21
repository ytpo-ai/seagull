# 规则总索引（docs/rules/）

本文件是 `docs/rules/` 下所有规则的**入口索引**。**开始任何工作前，必须先阅读本索引，并按其中引用的规则文档与约束执行**。

对应 Agent 的 5 项核心职责：

| 职责 | 规则文档 |
|---|---|
| 1. 工作意图识别与标准流程 | `PLAN.md`、`ENHANCE.md`、`FIX.md` |
| 2. 文档系统维护 | 本索引 + `docs/README.md` |
| 3. Git 与 Git Worktree 标准 | `GIT_WORKFLOW.MD` |
| 4. 项目设计规则约束 | `TECH_STACK.md` |
| 5. 测试与验收标准 | `TECH_STACK.md`（接口测试踩坑另见 `TEST_GUIDELINE.MD`） |

## 1. 规则文档索引

| 规则文档 | 主题 | 定位 |
|---|---|---|
| `TECH_STACK.md` | 技术栈规则（项目设计 + 测试验收） | 技术栈、命名、数据、启动、红线、测试、质量检查、验收（项目独立） |
| `DATA_DEFINITION.md` | 数据定义规范 | 数据模型必须定义独立 `id`（UUID）；接口对外只用 `id`、不用 `_id` |
| `ENV.md` | 环境变量维护规范 | 版本号（semver）+ `.env.example` 标记/整理约定；`.env` 只由脚本生成 |
| `DEPLOYMENT.md` | 部署文档编写规范 | 「部署环境变量清单」独立章节 + 部署项目名 + 环境文件/模板表格 |
| `FEATURE.md` | 功能文档维护规范及协议 | 功能文档层级结构、内容要求、需求追溯表、开发规范 |
| `REQUIREMENT.md` | 需求文档管理规范及协议 | 全局编号规则、文件命名、关联约定、状态定义 |
| `PLAN.md` | Plan 管理规范及协议 | 全局编号规则、执行流程、输出要求、文档要求 |
| `ENHANCE.md` | Enhance 增强规范及协议 | 补充已有 plan、复用同一分支、新增 requirement |
| `FIX.md` | Fix 修复记录规范及协议 | 执行流程、记录要求、文件命名与模板 |
| `DAILYLOG.md` | 日常进度记录规范及协议 | 工作日志记录规范 |
| `GIT_WORKFLOW.MD` | Git 工作流规范（per-plan 分支） | 分支/提交/协作规范 |
| `TEST_GUIDELINE.MD` | API 接口测试与编排验证规范 | 测试规范 |
| `UI.md` | UI 设计规范 | UI 设计规范 |

## 2. 文档 Session ID 记录协议

创建/更新文档时，把当前 Agent 会话标识写入「基本信息」的 `Agent Name` + `Agent Session` 字段，保证文档可回溯到产出会话。

- 该能力已提炼为**跨 Agent 工具通用**的技能 `agent-session-recording`（已移入 `app/data/seed/skills/` 并**全员内置** `builtinForAllBots: true`）；agent 需要时用该 skill 获取 session id。
- 通用结构：`内部编号/文档标识 + Agent Name + Agent Session`；`Agent Name` 写在 `Agent Session` 之前；`Agent Session` **必填**（session id 取不到时注明原因，不臆造）。
- 文档模板统一命名为 `_TEMPLATE.md`（与 `docs/product/_TEMPLATE.md` 一致）；新建文档时以对应目录下的 `_TEMPLATE.md` 为骨架。

## 3. 项目知识缓存协议（docs/guide + docs/technical）

项目知识的**缓存层**分为两个目录，避免每次开发都重复扫描大量代码：

| 目录 | 定位 | 内容侧重 |
|---|---|---|
| `docs/guide/` | **决策对比 + 稳定项目知识 + 规范/指南** | ① 跨库/跨方案**对比分析**（辅助决策）；② 不易变动的**结构性知识**（模块职责边界、协议约定、命名规范）；③ 开发**规范/指南**。避免复述易变的代码结构快照 |
| `docs/technical/` | **深度技术设计文档** | Agent **针对具体需求主动设计**的技术方案文档：详细架构设计、Schema/DTO 完整定义、算法说明、时序图、接口契约等 |

**执行流程**：
1. 接到开发需求后，**优先查阅 `docs/guide/` 和 `docs/technical/`** 下是否已有与当前需求相关的梳理文档
2. 如果已有文档覆盖所需上下文，可直接使用文档上下文，避免重复扫描代码（需要时仍可读代码确认）
3. 如果文档不存在或信息不足，再补充文档或阅读代码获取上下文
4. 代码扫描完成后，**如有必要**，将梳理结果回写，供后续 session 复用：
   - 探索项目代码得到的现状总结 → 写入 `docs/guide/`

**文档规范**：
- 文件命名：使用大写字母 + `&` 或 `_` 分隔的 `.MD` 格式，体现文档主题（如 `TOOL_MANAGEMENT_COMPARISON.MD`、`CORDIS_PLUGIN_MECHANISM.MD`）
- 内容范围：模块职责、核心链路、关键 Schema/DTO、调用关系、配置要点等**不易频繁变动的结构性知识**
- **优先沉淀决策/对比/结论**（跨库对比、方案取舍、协议约定），而非复述代码结构；范例：`TOOL_MANAGEMENT_COMPARISON.MD`
- 不适合放入的内容：临时调试记录、单次 fix 细节、频繁变动的业务逻辑快照
- **现状描述类快照**（复述代码结构）价值低且易失真：除非确需缓存，否则不写入；已存在的应在文档顶部标注「现状快照，以代码为准」
- 如果发现已有文档内容过时，应在本次开发中**顺带更新**，保持缓存有效性

## 4. 文档体系全景

| 目录 | 定位 | 内容侧重 |
|---|---|---|
| `docs/feature/` | **功能维度描述** | 功能说明、使用方式、配置项——"功能是什么" |
| `docs/plan/` | **计划方案** | 需求背景、执行步骤、里程碑——"计划做什么" |
| `docs/requirement/` | **需求管理** | issue/ticket 粒度的需求拆解、验收条件、状态跟踪——"具体要交付什么" |
| `docs/development/` | **开发记录** | 实现摘要、代码改动点、踩坑记录——"实际做了什么" |
| `docs/fix/` | **修复记录** | 问题现象、根因分析、修复动作——"修了什么" |
| `docs/guide/` | **决策对比 + 稳定项目知识 + 规范/指南** | 跨库对比决策、模块职责边界与协议约定、开发规范/指南——"该怎么选 / 怎么做" |
| `docs/technical/` | **深度技术设计** | 详细架构、完整数据模型、算法、时序图——"打算怎么做" |
| `docs/product/` | **产品层表达（上游真相源）** | 产品定位、决策、确定性事实（枚举/状态机/字段）——"为什么做 / 做什么" |
| `docs/product/ui/` | **UI 描述文档** | 界面形态（IA/页面/交互/状态呈现），**被 `docs/product/` 产品文档引用** |

**层级追溯关系**：
```
feature → plan → requirement → development + fix
```
- 每个 feature 文档中维护**需求追溯表**，串联完整链路
- 详见 `docs/feature/RULES.md` §2.3 和 `docs/requirement/RULES.md`

## 5. 开发前必读文档

**规则**：
1. **强制**：开始工作前，先阅读 `docs/architecture/PROJECT_STRUCTURE.md`，建立项目结构认知。
2. **涉及 bot 流程相关功能**：先阅读 `docs/architecture/ARCHITECTURE.md`，理解架构与微服务边界。
3. 查阅 `docs/guide/` 和 `docs/technical/` 获取技术上下文（见上述缓存协议）。
4. 找到对应的 **2级功能文档**（`docs/feature/`），从文档中收集功能设计意图，明确意图后再工作；需要时可继续阅读代码确认细节。
5. 项目新增资源数据时，一定先问询资源添加给哪个 app/module。

## 6. Daily Log 记录要求

- [ ] `docs/dailylog`下文档不应该被其他功能文档引用（仅供记录当天工作内容和影响范围）
