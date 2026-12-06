# Development: REQ-0194_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0194_DEVELOPMENT |
| 关联 Requirement | [REQ-0194](../requirement/REQ-0194_PROJECT_SEED_DATA.md) |
| 所属 Feature | [system/bootstrap](../feature/BOOTSTRAP.md) |
| 所属 Plan | [SYSTEM_BOOTSTRAP_SEED_PLAN](../plan/SYSTEM_BOOTSTRAP_SEED_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-e5defa54-ea46-465f-9ec9-be4d325c1b22 |
| 开发日期 | 2026-11-30 |
| 状态 | 已完成 |

## 2. 实现摘要

在 seed 引导数据中新增项目数据：新增 `app/data/seed/projects.json` 定义 Onboarding 示例项目，新增 `project-seed-loader.ts` 读 JSON → 解析 founder 员工 id 作为管理员 → 按 `slug` 幂等 upsert 到 `projects` 集合；`stepRolesToolsBotsInit` 完成后静默 seed（不新增可见步骤），`manifest` 版本 2 → 3。

## 3. 代码改动点

### 后端 / 数据

| 文件 | 改动说明 |
|------|----------|
| `app/data/seed/projects.json` | 新增 Onboarding 项目（`name/slug/description` + `adminRole=founder`）。 |
| `app/data/seed/manifest.json` | `version` 2 → 3，`bundles` 登记 `projects`。 |
| `app/backend/scripts/bootstrap/project-seed-loader.ts` | 新增加载器：`seedProjects(db)` 读 JSON → 按 `role=founder` 解析管理员员工 id → `slug` 归一化（与 `slugifyName` 一致）→ 按 `slug`（无 slug 回退 `name`）幂等 upsert `projects`；含独立 `--dry-run` 入口。 |
| `app/backend/scripts/bootstrap/bootstrap-steps.ts` | `stepRolesToolsBotsInit` 内、团队角色/bot seed 之后调用 `seedProjects`，返回结果并入 `projects`。 |
| `docs/feature/BOOTSTRAP.md` | 数据结构补充 `projects.json` 说明。 |
| `docs/plan/SYSTEM_BOOTSTRAP_SEED_PLAN.md` | 设计变更记录补记。 |

### 前端

无（静默 seed，不新增 Setup 步骤）。

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `projects` 集合 | 复用现有 `project.schema`（无 schema 变更），seed 按 `slug` 幂等 upsert。 |

## 4. 验证结果

- [x] JSON 文件全部可解析（`node JSON.parse` 校验通过）
- [x] Lint 通过（`eslint scripts/bootstrap/project-seed-loader.ts scripts/bootstrap/bootstrap-steps.ts`）
- [x] TypeCheck 通过（`tsc --noEmit`，改动文件零报错；仅剩 4 条与本次无关的既有 `mcp-client.controller.ts` 报错）
- [ ] 端到端落库 dry-run（依赖本机 Mongo，未执行，留待联调）

## 5. 踩坑记录

- slug 需与 `ProjectsService.slugifyName` 一致归一化（小写、URL 安全），否则 seed 项目目录名与「云端手动创建项目」产出不一致。
- 管理员不能写死 UUID：`admin.init` 生成的 founder 员工 `id` 是运行时随机值，需按 `role=founder` 动态解析。
- `memberIds` 需包含 `adminIds`（与 `createProject` 的 `adminIds ⊆ memberIds` 约定一致）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
