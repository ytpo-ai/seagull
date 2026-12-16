# Development: REQ-0239_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0239_DEVELOPMENT |
| 关联 Requirement | [REQ-0239](../requirement/REQ-0239_PROJECT_CREDENTIAL_AND_SEAGULL_DIR.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_PROJECT_PERMISSION_PLAN](../plan/BOT_PROJECT_PERMISSION_PLAN.md)（PLAN-0301） |
| 所属项目 | Seagull + Rock |
| Agent Name | lead |
| Agent Session | 6b20e4885dab153d44c10793-ea8e44b1-9ced-49e0-8d56-5c91fc2acb14 |
| 开发日期 | 2026-12-16 |
| 状态 | 已完成 |

## 2. Commit 记录

| Commit | 说明 |
|--------|------|
| `c1c5bb0c`（seagull） | feat(backend): Project botAuthKey 生成/轮换/脱敏 + connector 同步 |
| `1b2ab5f895`（rock） | feat(rock): 项目启用/停用/重置 + .seagull 目录迁移 |
| `ea7f40c63e`（rock） | feat(rock): 项目管理控制台新增启用/停用/重置密钥入口 |

## 3. 实现摘要

云端 `Project` 新增 `botAuthKey`（`select: false`，`sk-proj-` 前缀 32 字节随机串），创建时生成、支持轮换，普通 `GET /projects` 与 `toProjectResponse` 均不回显；内部 `getBotAuthKeys`/`listProjectSecrets` 走显式 `select('+botAuthKey')` 并按员工可见性过滤，供 agents 服务 connector `gateway/projects` 同步给 Rock。Rock 侧 `rock-project-manager` 新增 `enableProject/disableProject/rotateBotAuthKey`：启用时把 key 写入项目目录 `.seagull/project.json`（原子写入、0600、`.seagull/` 进 gitignore），activation 状态独立落 `.rock/project-activations.json`（不被 `syncProjects` 覆盖）；`rock-workspace` 把任务归档目录 `.tasks` 统一迁移到 `.seagull/tasks`（兼容旧 `tasks/` 与 `.tasks/`，幂等、保留历史），`rock-tasks` 归档扫描同步改走 `.seagull/tasks`。

## 4. 代码改动点

### 后端（seagull）

| 文件 | 改动说明 |
|------|----------|
| `app/backend/src/shared/schemas/project.schema.ts` | `Project` 新增 `botAuthKey?: string`（`select: false`，含说明） |
| `app/backend/src/modules/projects/projects.service.ts` | `createProject` 生成 key；新增 `generateBotAuthKey`、`rotateBotAuthKey`、`getBotAuthKeys`（存量懒生成）、`listProjectSecrets`；`toProjectResponse` 天然不含 key |
| `app/backend/src/modules/projects/projects.controller.ts` | 新增 `GET /projects/bot-auth-keys`（内部，必须签名上下文，且在 `:id` 之前声明）与 `POST /projects/:id/bot-auth-key/rotate` |
| `app/backend/apps/agents/src/modules/tools/internal-api-client.service.ts` | 新增 `listProjectSecrets(employeeId)` 调用内部端点 |
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts` | `pollProjects` 合并 `listProjectSecrets`，返回项追加 `botAuthKey` |

### Rock

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-project-manager/src/types.ts` | 新增 `SyncedProject`（含 `botAuthKey?`）、`ProjectActivation`、`ProjectRow.enabled`、`rockProjects/notEnabled` 错误码 |
| `packages/rock/rock-project-manager/src/projects.ts` | `projectsFrom` 透传 `botAuthKey`；`buildProjectRow` 增加 `enabled`，resolver 增加 `isProjectEnabled` |
| `packages/rock/rock-project-manager/src/activation.ts`（新增） | `.seagull/project.json` 原子写入（0600）+ gitignore 兜底 + activation 读写 + key 指纹 |
| `packages/rock/rock-project-manager/src/index.ts` | 新增 Remote `enableProject/disableProject/rotateBotAuthKey`；`sync` 缓存 key、剥离 secret 后 `syncProjects` |
| `packages/rock/rock-project-manager/src/client/ProjectsSection.tsx` | 项目卡片启用状态 Tag + footer「启用/停用/重置密钥」按钮，调用对应 Remote 并回写行（enhance UI 入口） |
| `packages/rock/rock-project-manager/src/client/locales.ts` | 新增启用状态 / 按钮 / toast 中英文案 |
| `packages/rock/rock-project-manager/src/client/rock-project-manager.module.css` | 启用按钮复用品牌 CTA 样式（`brandButton`） |
| `packages/rock/rock-workspace/src/service.ts` | 归档路径 `.tasks` → `.seagull/tasks`；`migrateTasksDir` 迁移 `tasks/`+`.tasks/` 到 `.seagull/tasks`（幂等） |
| `packages/rock/rock-tasks/src/work-records.ts` | `scanTaskFiles` 扫描 `.seagull/tasks` |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `projects.botAuthKey` | 新增可选字段（`select: false`）；存量项目由 `getBotAuthKeys` 懒生成补齐 |

## 5. 验证结果

- [x] 后端单元测试通过：`projects.service.bot-auth-key.spec.ts`（4）、`connector-gateway.service.spec.ts`（20）、`slugify.spec.ts`
- [x] Rock 单元测试通过：`rock-project-manager`（projects/filter/activation）、`rock-workspace/workspace.spec.ts`、`rock-tasks/work-records.spec.ts` 共 42 用例
- [x] 后端 lint 通过（改动文件 eslint 0 error）；Rock lefthook pre-commit lint/whitespace 通过
- [x] Rock `tsc -b`（三个受影响包）无报错；后端 `tsc --noEmit` 改动文件无报错
- [x] UI 改动：`rock-project-manager` client 三文件 oxlint 0 error；`pnpm exec vitest run packages/rock/rock-project-manager/tests` 通过（17 用例）
- 功能验证说明：GET /projects 不含 key（`toProjectResponse` 不含该字段）；connector 同步含 key（`pollProjects` 合并）；启用后 `.seagull/project.json` 0600 就位且 gitignore；`.tasks` → `.seagull/tasks` 迁移幂等保留历史（workspace 单测覆盖）；控制台项目卡片含启用状态 Tag 与启用/停用/重置按钮

## 6. 踩坑记录

- `GET /projects/bot-auth-keys` 必须声明在 `@Get(':id')` 之前，否则被参数路由吞掉。
- `select: false` 的字段在 `find()` 中不返回，取 key 必须显式 `.select('+botAuthKey')`。
- Rock 侧 key 只在内存 `projectSecrets` 缓存，`syncProjects` 持久化前剥离 `botAuthKey`，避免把 secret 写进 `projects.json`。
- `migrateTasksDir` 用「逐文件 rename + 目标已存在则删源」而非整目录 rename，兼容 `tasks`/`.tasks` 两种旧命名与部分迁移状态。

## 7. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
