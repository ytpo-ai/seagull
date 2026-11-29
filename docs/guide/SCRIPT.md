# SCRIPT — 项目脚本使用与功能整理

> 覆盖范围：后端（`app/backend/`）、前端（`app/frontend/`）、根目录（`package.json`）。
> 统一入口按 `seed` / `maintenance` / `migrate` / `shared` 分类，位于 `app/backend/scripts/`。
> 环境加载由 `scripts/shared/env-loader.ts` 统一负责（`.env` → `.env.development` → `.env.local`，不覆盖已有环境变量）。

## 设计目标

- 将 `app/backend/scripts` 拆分为 `seed` / `maintenance` / `migrate` / `shared`。
- 让内置工具 seed 脱离 `ToolService` 运行时上下文，支持纯脚本化执行。
- 统一 seed 入口与命名，降低运维入口复杂度。

## 1. 目录结构

```
app/backend/scripts/
├── seed/                    # 种子数据（统一入口 seed-runner.ts）
│   ├── seed-runner.ts       # 统一 seed 入口
│   ├── runner.ts            # 兼容别名，仅转发 seed-runner
│   ├── builtin-tool-seed.ts # 内置工具种子（纯脚本，直连 Mongo）
│   ├── role.ts              # Agent 角色种子
│   ├── role-seed.ts         # 转发 role.ts
│   ├── system-schedule.ts   # 系统调度/会议监控种子
│   ├── system-schedule-seed.ts # 转发 system-schedule.ts
│   ├── hr-agent-role-master.ts # HR 角色主数据绑定
│   ├── hr-agent-role-master-seed.ts # 转发 hr-agent-role-master.ts
│   └── provider-seed.ts            # 渠道（Provider）种子
├── bootstrap/               # 系统启动初始化（独立 worker + 分步执行器 + 团队模版加载器）
│   ├── bootstrap-worker.ts  # 独立常驻进程（brpop 消费初始化队列）
│   ├── bootstrap-steps.ts   # 分步执行器（admin/channels/models/roles-tools-bots）
│   ├── bootstrap-state.ts   # manifest 版本 + system_bootstrap 读写
│   └── team-seed-loader.ts  # 团队模版加载器（app/data/seed → agent_roles/agents）
├── maintenance/             # 运维任务（统一入口 maintenance-runner.ts）
│   ├── maintenance-runner.ts
│   ├── cleanup-runtime.ts
│   ├── cleanup-redis.ts
│   ├── cleanup-ended-meetings.ts
│   ├── backup-db.ts
│   ├── restore-db.ts
│   └── reset-user-password.ts  # 重置用户密码（账号运维，非 seed）
├── migrate/                 # 数据迁移脚本（一次性）
│   ├── agent-model-provider.ts
│   ├── agent-tier-4-level.ts
│   ├── backfill-session-token-cost.ts
│   ├── drop-agent-memo-versions.ts
│   └── remove-deleted-builtin-tools.ts
├── shared/
│   └── env-loader.ts        # 环境变量加载 + Mongo URI/Redis URL
├── channel-config-seed.ts   # 渠道配置种子（feishu 等）
└── import-agency-agents-prompts.mjs # Prompt 全量导入（node 直接运行）
```

## 2. 后端命令

### 2.1 构建 / 启动 / 开发

| npm 命令 | 说明 |
|----------|------|
| `build` / `build:all` | 依次构建 legacy/gateway/agents/ws/channel |
| `build:legacy` `build:gateway` `build:agents` `build:ws` `build:channel` | 单应用构建 |
| `start:legacy` / `start:gateway` / `start:agents` / `start:ws` / `start:channel` | 单应用 watch 启动 |
| `start:debug` | legacy 应用 debug + watch |
| `start:prod:*` | 各应用生产模式启动（`node dist/...`） |
| `dev:all` | 网关 watch 启动（gateway） |
| `reload` | `bash ./reload.sh`（进程重载） |

### 2.2 Seed（种子数据）

统一入口：`npm run seed:manual -- <args>`

| 参数 | 说明 |
|------|------|
| `--all` | 全量执行 7 个 seed |
| `--only=<a,b>` | 仅执行指定 seed（逗号分隔） |
| `--mode=sync` | 默认，全量对齐 |
| `--mode=append` | 追加模式（仅新增，不改已存在项） |
| `--dry-run` | 预演（只读，不写） |
| `--force` | 强制 |

内置 seed 任务：

| seed | 功能 | 执行上下文 |
|------|------|-----------|
| `model-management-agent` | 初始化「模型管理 Agent」记录 | Nest agents app |
| `builtin-tools` | 内置工具种子 + sync 时清理已删工具（`agent_tools`） | 脚本直连 Mongo |
| `default-model-registry` | 默认模型注册表 | Nest agents app |
| `system-schedules` | 系统调度 | Nest legacy app |
| `meeting-monitor` | 会议监控调度 | Nest legacy app |
| `agent-roles` | Agent 角色种子 | Nest legacy app |
| `hr-agent-role-master` | HR 角色主数据绑定 | 脚本直连 Mongo |

**Builtin Tool Seed 边界**（`builtin-tool-seed.ts`）：

- 数据源只 import、不复制：`BUILTIN_TOOLS`、`IMPLEMENTED_TOOL_IDS`；工具 ID 清理列表由脚本内 `TOOL_IDS_TO_PURGE_ON_SYNC` 定义。
- 直连集合：`agent_tools`、`agent_toolkits`。
- 不依赖 Nest app context，直接 `mongoose.connect()`。

**seed-runner 执行策略**：

- `builtin-tools` 由脚本层 `seedBuiltinTools(mode, { dryRun })` 执行。
- 仅当选中 `model-management-agent` / `default-model-registry` 时才初始化 `AgentsAppModule`（Nest agents 上下文）。
- `system-schedules` / `meeting-monitor` / `agent-roles` 按需初始化 legacy `AppModule`（Nest legacy 上下文）。
- `hr-agent-role-master` 经 `localRequire` 调用脚本层 `seedHrAgentRoleMasterBinding(mode, { dryRun })`。
- `--dry-run` 下：`builtin-tools` 走脚本层 dry-run；依赖 Nest 上下文的任务（`model-management-agent` / `default-model-registry` / `system-schedules` / `meeting-monitor` / `agent-roles`）输出 skip 日志、不执行写操作；`hr-agent-role-master` 输出 skip 日志（依赖 Mongo 读写上下文）。

独立 seed 命令：

| npm 命令 | 脚本文件 | 功能 |
|----------|----------|------|
| `maintain:reset-password` | `maintenance/reset-user-password.ts` | 重置用户密码（账号运维，非 seed） |
| `seed:channel-config` | `channel-config-seed.ts` | 初始化渠道配置（feishu/feishu-app） |
| `seed:system-schedules` | 转发 `seed:manual --only=system-schedules` | 系统调度 |
| `seed:meeting-monitor` | 转发 `seed:manual --only=meeting-monitor` | 会议监控 |
| （无 npm 别名） | `seed/provider-seed.ts` | 渠道（Provider）种子，`ts-node ... --dry-run` |
| （无 npm 别名） | `oneoff/import-agency-agents-prompts.mjs` | Prompt 全量导入（一次性，已归档 oneoff） |

### 2.3 Maintenance（运维）

统一入口：`npm run maintain -- --task=<name> <args>`

| task | 功能 | 关键参数 |
|------|------|----------|
| `cleanup-runtime` | 清理运行时数据 | `--execute --confirm=DELETE_RUNTIME_DATA` |
| `cleanup-redis` | 清理 Redis 缓存 | `--execute --confirm=FLUSH_REDIS_CACHE` |
| `cleanup-ended-meetings` | 删除已结束会议 | `--execute --confirm=DELETE_ENDED_MEETINGS`，可选 `--older-than-hours=168` |
| `backup` | Mongo 备份 | `--gzip` |
| `restore` | Mongo 恢复 | `--from=./backups/<dir> --drop --confirm=RESTORE_DATABASE` |

便捷别名：`maintain:cleanup-runtime`、`maintain:cleanup-redis`、`maintain:cleanup-ended-meetings`、`maintain:backup`、`maintain:restore`、`cleanup:agents-runtime`。

> 备份/恢复依赖 `mongodump` / `mongorestore`（`mongodb-database-tools`）。

**入口约束**：统一入口 `app/backend/scripts/maintenance/maintenance-runner.ts`，任务路由为 `cleanup-runtime` / `cleanup-redis` / `cleanup-ended-meetings` / `backup` / `restore`。runner 内采用 `require()`（CommonJS）加载子任务，避免 `ts-node` 动态 `import()` 在无扩展名场景下解析失败；`cleanup:agents-runtime` / `maintain:cleanup-runtime` 直接调用 `maintenance-runner.ts --task=cleanup-runtime`，确保 `npm run ... -- --execute --confirm=...` 参数完整透传。

### 2.4 Migrate（一次性数据迁移）

统一约定：`--dry-run` 预演（只读），去掉 `--dry-run` 执行写操作。

| npm 命令 | 脚本文件 | 功能 |
|----------|----------|------|
| `migrate:session-token-cost` | `migrate/backfill-session-token-cost.ts` | 回填 session token 成本 |
| `migrate:drop-agent-memo-versions` | `migrate/drop-agent-memo-versions.ts` | 删除 `agent_memo_versions` 集合 |
| `migrate:agent-tier-4-level` | `migrate/agent-tier-4-level.ts` | Agent/Role tier 3 级 → 4 级迁移 |
| `migrate:remove-deleted-builtin-tools` | `migrate/remove-deleted-builtin-tools.ts` | 批量移除已删除内建工具（含 `agents.tools`/`agent_roles.tools` 引用） |
| （无 npm 别名） | `migrate/agent-model-provider.ts` | `agents.model.provider` → `agents.model.providerId` |

### 2.5 系统启动初始化（bootstrap）

> 种子数据与脚本分离：数据落 `app/data/seed/`（manifest + 团队模版 + 模型快照），脚本只做「读 JSON → 写库」。触发链路：前端 Setup 向导 → `POST /api/bootstrap/commands` → Redis 队列 → 独立 worker 消费 → 更新 `system_bootstrap`。

| 命令 | 说明 |
|------|------|
| `bootstrap:worker` | 启动独立常驻 worker（`scripts/bootstrap/bootstrap-worker.ts`，brpop 消费初始化队列） |

- 状态检测：`GET /api/bootstrap/status`（`uninitialized` / `migrating` / `ready`）。
- 命令下发：`POST /api/bootstrap/commands`（`admin.init` / `channels.init` / `models.init` / `roles-tools-bots.init`）。
- 前端：`app/frontend/src/pages/Setup.tsx` + `BootstrapGate`（uninitialized/migrating 时进入向导）。
- 数据：`app/data/seed/`（`manifest.json`、`teams/{base,software-team,marketing-team}/roles.json+agents.json`、`models/model-catalog.json`）。

### 2.6 测试 / 质量

| npm 命令 | 说明 |
|----------|------|
| `lint` | eslint 修复 `src/apps/libs/test/**/*.ts` |
| `test` | jest 单元测试 |
| `test:watch` | jest watch |
| `test:cov` | jest 覆盖率 |
| `test:debug` | jest debug（`--inspect-brk`） |
| `test:e2e` | `jest --config ./test/jest-e2e.json` |
| `format` | prettier 格式化 `src`/`test` |

## 3. 前端命令（`app/frontend/`）

| npm 命令 | 说明 |
|----------|------|
| `dev` | Vite 开发服务器 |
| `build` | `tsc && vite build`（类型检查 + 构建产物） |
| `preview` | 本地预览构建产物 |

## 4. 根目录命令（E2E）

| npm 命令 | 说明 |
|----------|------|
| `test:e2e` | Playwright 全量 E2E |
| `test:e2e:smoke` | 冒烟（`-g @smoke-real`） |
| `test:e2e:headed` | 有头模式 |
| `test:e2e:ui` | Playwright UI 模式 |
| `test:e2e:report` | 展示 Playwright 报告 |

## 5. 通用约定

1. **先预演再执行**：涉及写/删除的脚本优先用 `--dry-run` 确认输出。
2. **危险操作需确认参数**：`cleanup-runtime`/`cleanup-redis`/`cleanup-ended-meetings`/`restore` 必须携带对应 `--confirm=...`。
3. **环境变量**：脚本统一经 `scripts/shared/env-loader.ts` 加载 `.env*`，Mongo URI 来自 `MONGODB_URI`（默认 `mongodb://localhost:27017/ai-agent-team`）。
4. **执行目录**：后端 npm 命令均以 `app/backend/` 为工作目录运行。
5. **数据源不复制**：`builtin-tool-seed.ts` 只 import `BUILTIN_TOOLS`/`IMPLEMENTED_TOOL_IDS`，已删工具清理清单 `TOOL_IDS_TO_PURGE_ON_SYNC` 为单一来源（`migrate:remove-deleted-builtin-tools` 复用同一清单）。

## 6. 关联文档

- `docs/guide/BACKEND_GUIDELINE.md`：后端开发规范。
- `app/backend/scripts/maintenance/maintenance-runner.ts`：运维任务路由实现。
- `app/backend/scripts/seed/seed-runner.ts`：seed 任务路由实现。
