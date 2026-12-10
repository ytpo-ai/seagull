# system/bootstrap 功能文档（系统启动初始化与 Seed 引导）

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | system/bootstrap（文件名即标识） |
| 所属 1 级模块 | system |
| Agent Name | dsh |
| Agent Session | session-2d134e30-7d44-4e38-971c-4268752315b9 |
| 状态 | in-progress |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-12-01 |

## 1. 功能设计

### 目标

把系统「首次启动初始化」与「seed 数据/格式变化后的升级」从手动脚本升级为**可观测流程**：首次启动走「前端 Setup 引导 + 后端 worker 执行」；seed 版本变化走「导航条非阻断升级提示」，由管理员决定是否迁移。

- 启动后检测三态：`uninitialized`（首次启动）/ `migrating`（manifest 版本落后，非阻断）/ `ready`。
- 首次启动分步引导：管理员账号 → 模型库同步（按渠道白名单过滤导入 + 进度展示）→ 渠道（DeepSeek 默认 + 多协议端点 + 全量模型库选默认模型）→ 团队模版（内置工具 → 内置 skill → 角色 → 半成品 bot；专属助理绑定管理员并设为全局模版，展示 bot 卡片）→ Onboarding 数据（示例项目 + 打卡任务）→ 引导工作总结页（「知晓，去登录」）。
- 种子数据与脚本分离：数据落 `app/data/seed/`（JSON + 全局 manifest 版本号），脚本只负责「读数据 → 写库」。

### 数据结构

- `app/data/seed/manifest.json`：`{ "version": <int>, "changelog": [...], "bundles": {...} }`，全局单版本号，版本递增即触发「seed 升级提示」；`changelog` 每条含 `version/title/severity/impact/changes`，`severity` ∈ `required`(必须)/`strong-recommended`(强烈建议)/`recommended`(建议)/`optional`(可以升级)。
- `app/data/seed/teams/<team-code>/roles.json` + `bot.json`：团队模版（角色 code/name/tier/tools/skills/defaultActiveSkillIds/permissions/promptTemplate + 半成品 bot 定义，bot 含独立 name + isActive）。
- `app/data/seed/models/model-catalog.json`：模型库本地化快照（导入时按白名单过滤）。
- `app/data/seed/models/provider-whitelist.json`：模型外部渠道白名单（21 渠道），`stepModelsInit` 只导入白名单内渠道的模型。
- `app/data/seed/projects.json`：项目种子数据（name/slug/description + 管理员标记 `adminRole`/`adminIds`），由 `onboarding-data` 步骤 seed 到 `projects` 集合（`project-seed-loader.ts`）。
- `app/data/seed/tasks.json`：任务种子数据（title/description/type/projectSlug），由 `onboarding-data` 步骤 seed 到 `work_items`（`task-seed-loader.ts`，executorId 空 = 任务池）。
- `app/data/seed/skills/`：seed skill 文档（13 个 `rock-*.md` + `seagull-bot-rd-worker.md`），由 `roles-tools-bots` 步骤复用 `SkillDocLoaderService.loadDocs()` + `buildSkillSeedDoc()` 解析 frontmatter/正文 → 按 slug 幂等写 `agent_skills`；`builtinForAllBots: true` 的 skill id 作为 `builtinSkillIds` 回传，与 `roles.json` 的 `skills`/`defaultActiveSkillIds`（slug）合并后绑定 bot（专属助理也带内置 skill，`rock-assistant-work-guidance` 仍入 `defaultActiveSkillIds`；`seagull-bot-rd-worker` 标记 `deployToExecutor`，由软件团队 `technical-architect`/`product-manager` 角色绑定并默认激活、专属助理一并绑定供部署安装）。
- DB 集合 `system_bootstrap`：`status` / `seedManifestVersion` / `installedTeamTemplate` / `defaultModelId` / `defaultProviderId` / `steps`（分步进度，含 `imported/total`）/ 时间戳。
- 模型 ID 格式统一为 `{渠道}/{模型}`（如 `deepseek/deepseek-flash`）；渠道集合为 `agent_providers`。

### 核心逻辑

```
首次启动（uninitialized）
  前端 Setup 向导
    └─> POST /api/bootstrap/commands  (下发初始化指令)
          └─> Redis 队列 bootstrap:command:queue
                └─> bootstrap-worker (独立常驻进程) brpop 消费
                      ├─> 分步执行：admin.init / models.init / channels.init / roles-tools-bots.init / onboarding-data.init
                      ├─> 更新 system_bootstrap 状态 + 进度
                      └─> publish 进度到 bootstrap:progress
    <─ 前端轮询 GET /api/bootstrap/status / 订阅 progress 展示进度

seed 版本变化（migrating，非阻断）
  GET /api/bootstrap/status 返回 upgrade（pending 变更 + 建议级别）
    └─> 导航条 SeedUpgradeNotice（仅管理员）提示
          └─> 点击弹窗：查看各版本 title/severity/impact/changes + 建议级别
                └─> 「立即迁移」→ onboarding-data.init（worker 重灌 seed + 回填版本号）
                      └─> 轮询 status 直到 ready → 提示消失
```

## 2. 需求追溯

| Plan | Requirement | Development | Fix |
|------|------------|-------------|-----|
| [SYSTEM_BOOTSTRAP_SEED_PLAN](../plan/SYSTEM_BOOTSTRAP_SEED_PLAN.md) | [REQ-0186 SEED_DATA_LAYER](../requirement/REQ-0186_SEED_DATA_LAYER.md) | [开发记录](../development/REQ-0186_DEVELOPMENT.md) | — |
| 同上 | [REQ-0187 BOOTSTRAP_WORKER_API](../requirement/REQ-0187_BOOTSTRAP_WORKER_API.md) | [开发记录](../development/REQ-0187_DEVELOPMENT.md) | — |
| 同上 | [REQ-0188 BOOTSTRAP_SETUP_WIZARD](../requirement/REQ-0188_BOOTSTRAP_SETUP_WIZARD.md) | [开发记录](../development/REQ-0188_DEVELOPMENT.md) | — |
| 同上 | [REQ-0194 PROJECT_SEED_DATA](../requirement/REQ-0194_PROJECT_SEED_DATA.md) | [开发记录](../development/REQ-0194_DEVELOPMENT.md) | — |
| 同上 | [REQ-0195 ONBOARDING_CHECKIN](../requirement/REQ-0195_ONBOARDING_CHECKIN.md) | [开发记录](../development/REQ-0195_DEVELOPMENT.md) | — |
| [SEED_UPGRADE_NOTICE_PLAN](../plan/SEED_UPGRADE_NOTICE_PLAN.md) | [REQ-0215 SEED_UPGRADE_NOTICE](../requirement/REQ-0215_SEED_UPGRADE_NOTICE.md) | [开发记录](../development/REQ-0215_DEVELOPMENT.md) | [迁移卡死修复](../fix/2026-12-10-bootstrap-migration-stuck.md) |

## 3. 相关文档

- 规划文档：`docs/plan/SYSTEM_BOOTSTRAP_SEED_PLAN.md`
- 需求文档：`docs/requirement/REQ-0186_*.md` / `REQ-0187_*.md` / `REQ-0188_*.md` / `REQ-0194_*.md` / `REQ-0195_*.md`
- 升级提示（非阻断）：`docs/plan/SEED_UPGRADE_NOTICE_PLAN.md` / `docs/requirement/REQ-0215_*.md` / `docs/development/REQ-0215_DEVELOPMENT.md`
- 技术文档：`docs/technical/`（模型同步 `MODEL_DATA_SYNC_AND_FILTERING.MD`；Redis 消息 `INNER_MESSAGE_REDIS_EVENT_SUBSCRIPTION_ROUTING_DESIGN.md`）
- 指南文档：`docs/guide/SCRIPT.md`

## 4. 相关代码文件

- 后端：`app/backend/scripts/bootstrap/`（worker + 步骤实现 + 加载器）、`app/data/seed/`、`system_bootstrap` schema；升级提示判定 `app/backend/libs/common/src/bootstrap.constants.ts`（`resolveSeedUpgrade`）+ `app/backend/src/modules/bootstrap/bootstrap.service.ts`（`getStatus().upgrade`）。
- 前端：`app/frontend/src/pages/Setup*.tsx`（首次启动向导）+ 路由门禁（`App.tsx` `BootstrapGate`）+ `app/frontend/src/components/SeedUpgradeNotice.tsx`（导航条升级提示）。
