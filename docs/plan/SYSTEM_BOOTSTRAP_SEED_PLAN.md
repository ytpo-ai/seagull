# Plan: 系统启动初始化与 Seed 数据化重构（SYSTEM_BOOTSTRAP_SEED）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0282 |
| 所属 Feature | [system/bootstrap](../feature/BOOTSTRAP.md) |
| 需求管理 ID | — |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-77959d4e-5c3e-48e2-b6c8-237ca62b5f50 |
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
2. 首次启动**分步引导**：管理员账号 → 渠道（可跳过+选默认模型）→ 模型库本地化 → 团队模版（角色 + 内置工具 + 半成品 bot）。
3. **数据与脚本分离**：种子数据落 `app/data/seed/`（JSON，版本化），脚本负责「读数据 → 写库」。
4. **触发链路**：前端向导 → API → Redis 消息 → 独立 worker 消费 → 更新 `system_bootstrap` + 进度回推。

## 4. 执行步骤

1. [ ] **数据契约与状态模型**：定义 `app/data/seed/manifest.json`（全局版本号 + bundle 清单）、`system_bootstrap` 集合结构（status / seedManifestVersion / installedTeamTemplate / defaultModelId / steps 进度）、团队模版 JSON schema（roles.json + agents.json）。
2. [ ] **seed 数据落盘 + 脚本改加载器**：角色定义从 `role.ts` 拆为 `app/data/seed/teams/{software-team,marketing-team}/`；模型库导出 `app/data/seed/models/model-catalog.json`；渠道预设导出 `app/data/seed/channels/presets.json`；内置工具保持代码单一来源（`builtin-tool-catalog.ts`）不入 app/data/seed。
3. [ ] **bootstrap worker（独立常驻进程）**：`scripts/bootstrap/bootstrap-worker.ts`，`brpop` 消费 `bootstrap:command:queue`，分步执行（admin.init / channels.init / models.init / roles-tools-bots.init），写 `system_bootstrap`，`publish` 进度到 `bootstrap:progress`，幂等 + 重试 + 死信（复用 `memo-write-command-consumer` 范式）。
4. [ ] **后端 API + 状态检测**：`GET /api/bootstrap/status`（三态判定）、`POST /api/bootstrap/commands`（下发指令）；启动检测逻辑（无 admin 且无 bootstrap 记录 → 首次启动；记录存在但 `seedManifestVersion` 落后 → 需迁移）。
5. [ ] **前端 Setup 向导**：新页面 + 路由守卫（uninitialized/migration → 重定向）；步骤 = 管理员 → 渠道（可跳过+选默认模型+跳过提示）→ 模型库本地化 → 团队模版单选 + 角色/工具/bot 初始化；进度展示（轮询 + 订阅 progress）。
6. [ ] **错位脚本清理 + 迁移触发 + 部署接线**：`initial-admin-user-seed.ts` 并入 admin.init；`reset-user-password.ts` 移入 maintenance；`import-agency-agents-prompts.mjs` 归档 oneoff；manifest 版本递增触发 migration；`docker-compose.yml`/`reload.sh` 挂 worker；更新 `docs/guide/SCRIPT.md` 与 feature/requirement 追溯表。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0186 | seed 数据层（app/data/seed + manifest + system_bootstrap 集合 + 脚本改加载器） | [链接](../requirement/REQ-0186_SEED_DATA_LAYER.md) | done |
| REQ-0187 | bootstrap 执行链路（独立 worker + 状态检测 + 后端 API） | [链接](../requirement/REQ-0187_BOOTSTRAP_WORKER_API.md) | done |
| REQ-0188 | 前端 Setup 向导（首次启动引导 + 迁移触发） | [链接](../requirement/REQ-0188_BOOTSTRAP_SETUP_WIZARD.md) | done |

## 6. 关键影响点

- **后端**：新增独立 bootstrap worker 进程 + bootstrap 模块 + `system_bootstrap` 集合 + 2 个 API（status/commands）；`scripts/seed/` 改造为加载器。
- **前端**：新增 Setup 向导页 + 路由守卫 + 进度展示。
- **数据库**：新增 `system_bootstrap` 集合；角色定义从代码迁到 JSON（tier 显式声明）。
- **数据**：新增 `app/data/seed/` 树 + manifest。
- **API**：`GET /api/bootstrap/status`、`POST /api/bootstrap/commands`。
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
- 半成品 bot 模型绑定规则：channel 初始化时选默认模型 → bot 用该模型；跳过 channel → bot 模型留空，需逐个手动设置（跳过时明确提示）。
