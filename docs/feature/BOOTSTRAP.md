# system/bootstrap 功能文档（系统启动初始化与 Seed 引导）

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | system/bootstrap（文件名即标识） |
| 所属 1 级模块 | system |
| Agent Name | dsh |
| Agent Session | session-77959d4e-5c3e-48e2-b6c8-237ca62b5f50 |
| 状态 | in-progress |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-11-29 |

## 1. 功能设计

### 目标

把系统「首次启动初始化」与「seed 数据/格式变化后的迁移」从手动脚本升级为**前端引导 + 后端 worker 执行**的可观测流程：

- 启动后检测三态：`uninitialized`（首次启动）/ `migration_needed`（manifest 版本落后）/ `ready`。
- 首次启动分步引导：管理员账号 → 渠道（可跳过+选默认模型）→ 模型库本地化 → 团队模版（角色 + 内置工具 + 半成品 bot）。
- 种子数据与脚本分离：数据落 `app/data/seed/`（JSON + 全局 manifest 版本号），脚本只负责「读数据 → 写库」。

### 数据结构

- `app/data/seed/manifest.json`：`{ "version": <int>, "bundles": [...] }`，全局单版本号，版本递增即触发迁移。
- `app/data/seed/teams/<team-code>/roles.json` + `agents.json`：团队模版（角色 code/name/tier/tools/permissions/promptTemplate + 半成品 bot 定义）。
- `app/data/seed/models/model-catalog.json`：模型库本地化快照。
- `app/data/seed/channels/presets.json`：渠道预设（可跳过）。
- DB 集合 `system_bootstrap`：`status` / `seedManifestVersion` / `installedTeamTemplate` / `defaultModelId` / `steps`（分步进度）/ 时间戳。

### 核心逻辑

```
前端 Setup 向导
  └─> POST /api/bootstrap/commands  (下发初始化指令)
        └─> Redis 队列 bootstrap:command:queue
              └─> bootstrap-worker (独立常驻进程) brpop 消费
                    ├─> 分步执行：admin.init / channels.init / models.init / roles-tools-bots.init
                    ├─> 更新 system_bootstrap 状态 + 进度
                    └─> publish 进度到 bootstrap:progress
  <─ 前端轮询 GET /api/bootstrap/status / 订阅 progress 展示进度
```

## 2. 需求追溯

| Plan | Requirement | Development | Fix |
|------|------------|-------------|-----|
| [SYSTEM_BOOTSTRAP_SEED_PLAN](../plan/SYSTEM_BOOTSTRAP_SEED_PLAN.md) | [REQ-0186 SEED_DATA_LAYER](../requirement/REQ-0186_SEED_DATA_LAYER.md) | [开发记录](../development/REQ-0186_DEVELOPMENT.md) | — |
| 同上 | [REQ-0187 BOOTSTRAP_WORKER_API](../requirement/REQ-0187_BOOTSTRAP_WORKER_API.md) | [开发记录](../development/REQ-0187_DEVELOPMENT.md) | — |
| 同上 | [REQ-0188 BOOTSTRAP_SETUP_WIZARD](../requirement/REQ-0188_BOOTSTRAP_SETUP_WIZARD.md) | [开发记录](../development/REQ-0188_DEVELOPMENT.md) | — |

## 3. 相关文档

- 规划文档：`docs/plan/SYSTEM_BOOTSTRAP_SEED_PLAN.md`
- 需求文档：`docs/requirement/REQ-0186_*.md` / `REQ-0187_*.md` / `REQ-0188_*.md`
- 技术文档：`docs/technical/`（模型同步 `MODEL_DATA_SYNC_AND_FILTERING.MD`；Redis 消息 `INNER_MESSAGE_REDIS_EVENT_SUBSCRIPTION_ROUTING_DESIGN.md`）
- 指南文档：`docs/guide/SCRIPT.md`

## 4. 相关代码文件

- 后端：`app/backend/scripts/bootstrap/`（worker + 步骤实现 + 加载器）、`app/data/seed/`、`system_bootstrap` schema。
- 前端：`app/frontend/src/pages/Setup*.tsx`（向导）+ 路由守卫。
