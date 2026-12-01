# Plan: 系统启动初始化与 Seed 数据化重构（SYSTEM_BOOTSTRAP_SEED）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0282 |
| 所属 Feature | [system/bootstrap](../feature/BOOTSTRAP.md) |
| 需求管理 ID | — |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-2d134e30-7d44-4e38-971c-4268752315b9 |
| 状态 | done |
| 优先级 | high |
| 创建日期 | 2026-11-29 |

## 2. 背景

当前 seed 数据通过 `app/backend/scripts/seed/` 下的脚本**手动 npm 触发**写入 DB，存在以下问题：

1. **启动即静默写入**（用户印象）与「手动脚本」混淆：启动期仅有 `ModelManagementService.onModuleInit → syncCatalogToRegistry()` 自动同步模型目录；角色/工具/schedule 等 seed 靠 `pnpm run seed:manual` 手动执行，缺少「系统是否就绪」的可观测状态。
2. **seed 目录混入错位脚本**：`seed/initial-admin-user-seed.ts`（建管理员）、`seed/reset-user-password.ts`（重置密码）是账号操作而非 seed 数据；`import-agency-agents-prompts.mjs` 是一次性导入。
3. **种子数据与代码耦合**：角色定义写在 `scripts/seed/role.ts` 代码里，团队模版无法以数据形态扩展（软研团队/市场团队等）。

目标：把「种子数据」与「初始化脚本」分离，数据落 `app/data/seed/`（JSON + 全局 manifest 版本号），脚本变为通用加载器；启动后检测 `system_bootstrap` 状态，由前端 Setup 向导通过 Redis 消息触发**独立常驻 bootstrap worker** 执行初始化，并同步状态到 DB。

> 前提：项目处于开发期，无生产级数据，允许从 0 规划启动与种子数据，不兼容旧数据。

## 3. 目标

1. 启动后**三态检测**：`uninitialized`（首次启动）/ `migration_needed`（manifest 版本落后）/ `ready`。
2. 首次启动**分步引导**：管理员账号 → 模型库同步 → 渠道（自定义渠道表单，可跳过）→ 团队模版（角色 + 内置工具 + 半成品 bot）。
3. **数据与脚本分离**：种子数据落 `app/data/seed/`（JSON，版本化），脚本负责「读数据 → 写库」。
4. **触发链路**：前端向导 → API → Redis 消息 → 独立 worker 消费 → 更新 `system_bootstrap` + 进度回推。

## 4. 执行步骤

1. [ ] **数据契约与状态模型**：定义 `app/data/seed/manifest.json`（全局版本号 + bundle 清单）、`system_bootstrap` 集合结构（status / seedManifestVersion / installedTeamTemplate / defaultModelId / steps 进度）、团队模版 JSON schema（roles.json + bot.json）。
2. [ ] **seed 数据落盘 + 脚本改加载器**：角色定义从 `role.ts` 拆为 `app/data/seed/teams/{software-team,marketing-team}/`；模型库导出 `app/data/seed/models/model-catalog.json`；渠道预设导出 `app/data/seed/channels/presets.json`；内置工具保持代码单一来源（`builtin-tool-catalog.ts`）不入 app/data/seed。
3. [ ] **bootstrap worker（独立常驻进程）**：`scripts/bootstrap/bootstrap-worker.ts`，`brpop` 消费 `bootstrap:command:queue`，分步执行（admin.init / channels.init / models.init / roles-tools-bots.init），写 `system_bootstrap`，`publish` 进度到 `bootstrap:progress`，幂等 + 重试 + 死信（复用 `memo-write-command-consumer` 范式）。
4. [ ] **后端 API + 状态检测**：`GET /api/bootstrap/status`（三态判定）、`POST /api/bootstrap/commands`（下发指令）；启动检测逻辑（无 admin 且无 bootstrap 记录 → 首次启动；记录存在但 `seedManifestVersion` 落后 → 需迁移）。
5. [ ] **前端 Setup 向导**：新页面 + 路由守卫（uninitialized/migration → 重定向）；步骤 = 管理员 → 模型库同步 → 渠道（自定义渠道表单：名称/协议端点/API Key + 简化模型多选，可跳过）→ 团队模版单选 + 角色/工具/bot 初始化；进度展示（轮询 + 订阅 progress）。
6. [ ] **错位脚本清理 + 迁移触发 + 部署接线**：`initial-admin-user-seed.ts` 并入 admin.init；`reset-user-password.ts` 移入 maintenance；`import-agency-agents-prompts.mjs` 归档 oneoff；manifest 版本递增触发 migration；`docker-compose.yml`/`reload.sh` 挂 worker；更新 `docs/guide/SCRIPT.md` 与 feature/requirement 追溯表。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0186 | seed 数据层（app/data/seed + manifest + system_bootstrap 集合 + 脚本改加载器） | [链接](../requirement/REQ-0186_SEED_DATA_LAYER.md) | done |
| REQ-0187 | bootstrap 执行链路（独立 worker + 状态检测 + 后端 API） | [链接](../requirement/REQ-0187_BOOTSTRAP_WORKER_API.md) | done |
| REQ-0188 | 前端 Setup 向导（首次启动引导 + 迁移触发） | [链接](../requirement/REQ-0188_BOOTSTRAP_SETUP_WIZARD.md) | done |
| REQ-0194 | 项目种子数据（Onboarding 示例项目 + 加载器 + 静默 seed） | [链接](../requirement/REQ-0194_PROJECT_SEED_DATA.md) | done |
| REQ-0195 | Onboarding 打卡（打卡工具 + 数据 + 看板 + 任务 seed + 引导步骤重构） | [链接](../requirement/REQ-0195_ONBOARDING_CHECKIN.md) | done |

## 6. 关键影响点

- **后端**：新增独立 bootstrap worker 进程 + bootstrap 模块 + `system_bootstrap` 集合 + 3 个 API（status/models/commands）；`scripts/seed/` 改造为加载器。
- **前端**：新增 Setup 向导页 + 路由守卫 + 进度展示。
- **数据库**：新增 `system_bootstrap` 集合；角色定义从代码迁到 JSON（tier 显式声明）。
- **数据**：新增 `app/data/seed/` 树 + manifest。
- **API**：`GET /api/bootstrap/status`、`GET /api/bootstrap/models`、`POST /api/bootstrap/commands`。
- **部署**：多一个常驻 worker（compose/pm2）。
- **文档**：`docs/guide/SCRIPT.md`、feature/requirement/development 追溯。

## 7. 风险与依赖

| 风险 | 应对 |
|------|------|
| worker 中途崩溃 | 步骤幂等 + 状态可续跑，重入同一命令不重复写 |
| 角色 tier 原为 roleCode 推导代码逻辑 | JSON 显式带 `tier` 字段，不再依赖 `agent-tier.ts` 推导 |
| 模型快照与 models.dev 漂移 | 提供「重新导出快照」入口/脚本 |
| worker 生命周期守护 | 纳入 compose，与现有 consumer 对齐守护方式 |
| 跳过渠道后 bot 无模型 | 前端强提示 + bot 列表空模型标记 |
| 内置工具与 app/data/seed 的边界 | 内置工具保持代码单一来源，仅角色/团队/模型/渠道入 app/data/seed |

## 8. 备注

- 三个已确认约定：① 内置工具不进 app/data/seed；② 角色 tier 在 JSON 显式声明；③ manifest 用全局单版本号判定迁移。
- 半成品 bot 模型绑定规则：跳过 channel → bot 模型留空，需逐个手动设置（跳过时明确提示）。

## 9. 设计变更记录

| 日期 | 变更 |
|------|------|
| 2026-11-30 | 步骤顺序由「管理员 → 渠道 → 模型 → 团队模版」调整为「管理员 → 模型库同步 → 渠道 → 团队模版」（创建渠道依赖模型列表，故模型同步前置）；渠道步骤由「遍历官方预设建占位渠道（可跳过 + 选默认模型）」改为「创建自定义渠道表单（名称/协议端点/API Key + 简化模型多选，可跳过）」，后端 `stepChannelsInit` 改为按 payload 加密 Key 创建 active 渠道；新增公开端点 `GET /api/bootstrap/models` 供渠道步骤做服务端分页/搜索的模型选择。 |
| 2026-11-30 | 模型 ID 格式全局统一为 `{渠道}/{模型}`（斜杠），`buildModelId` 抽出到 `model-taxonomy.ts`；引导页默认模型、渠道 `supportedModels`、bot `model.id` 对齐新格式。 |
| 2026-11-30 | 团队模版 seed 文件 `agents.json` → `bot.json`，bot 增加独立名称（与角色名区分），团队步骤卡片展示 bot名/角色/职能。 |
| 2026-11-30 | 管理员步骤默认值：用户名 `Admin`、邮箱 `admin@seagull.dev`。 |
| 2026-11-30 | `stepModelsInit` 按渠道白名单（`app/data/seed/models/provider-whitelist.json`，21 渠道）过滤导入，非白名单渠道不在启动时导入；模型写入改为批量 `insertMany` + 分块进度上报（`imported/total`），解决单条写入超时。 |
| 2026-11-30 | 渠道步骤改为多协议端点（Chat/Responses/Messages，预填 DeepSeek，与渠道编辑页一致）；默认模型选择改为全量模型库搜索，支持 `{渠道}/{关键字}` 精确过滤，选项显示「模型名 + 模型ID（斜杠格式）」。 |
| 2026-11-30 | 渠道/agent 集合命名统一：`providers` → `agent_providers`、`agents` → `agent_bots`、`mcp_client_servers` → `agent_mcp_client_servers`。 |
| 2026-11-30 | 新增项目种子数据：`app/data/seed/projects.json` + `project-seed-loader.ts`，在 `roles-tools-bots` 步骤完成后静默 seed（管理员按 `adminRole=founder` 解析 bootstrap 系统管理员员工 id，slug 与 `slugifyName` 一致归一化）；manifest 版本 2 → 3。 |
| 2026-11-30 | 新增「Onboarding 打卡」端到端：打卡工具 `builtin.work.checkin.create` + `bot_checkins` 集合 + 概览页看板 + 打卡任务 seed（`tasks.json`/`task-seed-loader`，任务池）；把项目/任务归入独立第 5 步 `onboarding-data.init`（撤销 `roles-tools-bots` 静默 seed），新增引导工作总结页；manifest 版本 3 → 4。 |
| 2026-11-30 | rock skill 迁移到 seed + 引导绑定：`docs/skill/rock-*.md`（13 个）移入 `app/data/seed/skills/`；新增 `skill-seed-loader.ts`（复用 `SkillDocLoaderService.parseContent` 解析 → 按 slug 幂等写 `agent_skills`），在 `stepRolesToolsBotsInit`（seedTeamBots 后）把全部 rock skill 绑定给专属助理 bot（`roleId=role-human-exclusive-assistant`，`rock-assistant-work-guidance` 入 `defaultActiveSkillIds`）；manifest 版本 4 → 5。 |
| 2026-12-01 | 团队 bot 引导优化：① `roles-tools-bots` 步骤顺序改为「内置工具 → 内置 skill（写文档，产出 slug→id）→ 角色 → 半成品 bot → 专属助理绑定 Admin + 设全局模版」；② bot `isActive` 数据化（`bot.json` `defaults.isActive=true` + 单 bot 覆盖，HR总监/系统助理默认 false）；③ 角色工具调整（所有角色默认 `builtin.work.message.create` + `builtin.work.checkin.create`，HR总监/系统助理集成全部 26 个内置工具，专属助理集成任务工具，会议助理集成全部会议工具）；④ skill 绑定数据驱动（`roles.json` `skills`/`defaultActiveSkillIds`，专属助理预置全部 rock skill）；manifest 版本 5 → 6。 |
