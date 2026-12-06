# Development: REQ-0186_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0186_DEVELOPMENT |
| 关联 Requirement | [REQ-0186](../requirement/REQ-0186_SEED_DATA_LAYER.md) |
| 所属 Feature | [system/bootstrap](../feature/BOOTSTRAP.md) |
| 所属 Plan | [SYSTEM_BOOTSTRAP_SEED_PLAN](../plan/SYSTEM_BOOTSTRAP_SEED_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-77959d4e-5c3e-48e2-b6c8-237ca62b5f50 |
| 开发日期 | 2026-11-29 |
| 状态 | 已完成 |

## 2. 实现摘要

建立 `app/data/seed/` 数据层与 `system_bootstrap` 状态集合，实现「种子数据与脚本分离」：种子数据落 JSON（manifest 版本 + 团队模版 + 模型快照），脚本只做「读 JSON → 写库」。角色定义从 `scripts/seed/role.ts` 迁出为团队模版 JSON（base/软件/市场），`tier` 显式声明；模型快照由 `AVAILABLE_MODELS` 导出；内置工具保持代码单一来源。

## 3. 代码改动点

### 后端 / 数据

| 文件 | 改动说明 |
|------|----------|
| `app/data/seed/manifest.json` | 全局版本号 `version=1` + bundle 清单（base/software-team/marketing-team/models）。 |
| `app/data/seed/teams/{base,software-team,marketing-team}/roles.json` | 10 个角色（删除 executive-lead/executive-assistant/administrative-assistant），`tier` 显式声明。 |
| `app/data/seed/teams/{base,software-team,marketing-team}/bot.json` | 半成品 bot 骨架（isActive=false、model=null、personality/learningAbility 默认）。 |
| `app/data/seed/models/model-catalog.json` | 69 个模型本地化快照（脚本生成）。 |
| `app/backend/src/shared/schemas/system-bootstrap.schema.ts` | 新增 `system_bootstrap` 集合 schema（status/seedManifestVersion/installedTeamTemplate/defaultModelId/steps）。 |
| `app/backend/scripts/bootstrap/team-seed-loader.ts` | 团队模版加载器：读 base+team JSON → 幂等 upsert `agent_roles`/`agents`（含权限派生）。 |
| `app/backend/scripts/seed/export-model-catalog.ts` | 模型快照可重复导出脚本。 |
| `.gitignore` | 新增 `!app/data/seed/` + `!app/data/seed/**` 例外，纳入版本控制。 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 新增集合 `system_bootstrap` | 记录启动/初始化状态与分步进度。 |
| `agent_roles` / `agents` | 由团队模版 JSON 幂等写入（复用现有 schema，无 schema 变更）。 |

## 4. 验证结果

- [x] JSON 文件全部可解析（`node JSON.parse` 校验通过）
- [x] TypeScript 语法加载通过（`ts-node --transpile-only` 加载 team-seed-loader + system-bootstrap.schema）
- [ ] 端到端落库 dry-run（依赖本机 Mongo，未执行，留待联调）

## 5. 踩坑记录

- `@nestjs/mongoose` 的 `@Prop` 对 union 类型（如 `BootstrapStatus`）在 `reflect-metadata` 下会抛 `CannotDetermineTypeError`，需显式 `type: String`。
- 员工集合已是 `u_employees`（rename-member-collections 迁移后），旧 `initial-admin-user-seed.ts` 仍写 `employees`，属错位遗留；新 loader 统一用 `u_employees`。
- `.gitignore` 的 `app/data/*` 会忽略 `app/data/seed/` 整个目录，需在 `.gitignore` 加 `!app/data/seed/` + `!app/data/seed/**` 例外才能纳入版本控制。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
