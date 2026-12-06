# Requirement: REQ-0186_SEED_DATA_LAYER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0186 |
| 所属 Feature | [system/bootstrap](../feature/BOOTSTRAP.md) |
| 所属 Plan | [SYSTEM_BOOTSTRAP_SEED_PLAN](../plan/SYSTEM_BOOTSTRAP_SEED_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-77959d4e-5c3e-48e2-b6c8-237ca62b5f50 |
| 状态 | done |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-11-30 |

## 2. 需求描述

### 2.1 背景

种子数据与代码耦合（角色写在 `scripts/seed/role.ts`），团队模版无法以数据形态扩展；缺少「种子数据版本」概念，无法判定「数据/格式变化需迁移」。

### 2.2 目标

建立 `app/data/seed/` 数据层与 `system_bootstrap` 状态集合，把角色/团队/模型/渠道以 JSON 落盘并版本化；`scripts/seed/` 改造为通用「读 JSON → 写库」加载器。

### 2.3 验收条件

- [ ] `app/data/seed/manifest.json` 存在，含全局版本号 `version` 与 bundle 清单。
- [ ] `app/data/seed/teams/software-team/` 与 `app/data/seed/teams/marketing-team/` 下各有 `roles.json` + `bot.json`，角色含 `tier` 显式字段。
- [ ] `app/data/seed/models/model-catalog.json` 为模型库本地化快照；`app/data/seed/channels/presets.json` 为渠道预设。
- [ ] 新增 `system_bootstrap` 集合 schema（status / seedManifestVersion / installedTeamTemplate / defaultModelId / defaultProviderId / steps / 时间戳）。
- [ ] `scripts/seed/` 加载器改为从 `app/data/seed/` 读数据写库，不再内联角色数据。
- [ ] 内置工具仍以 `builtin-tool-catalog.ts` 为单一来源，不入 app/data/seed。

## 3. 技术方案摘要

- 新增 `app/data/seed/` 目录树 + `manifest.json`；角色定义从 `scripts/seed/role.ts` 迁出为 JSON（`tier` 显式声明，不再依赖 `agent-tier.ts` 推导）。
- 模型快照数据源为现有 `AVAILABLE_MODELS`（`src/config/models.ts`）+ models.dev 目录快照，导出为 JSON。
- `system_bootstrap` 用 mongoose schema（`strict` 常规），单文档（或按 `_id: 'singleton'`）记录。
- 加载器统一经 `scripts/shared/env-loader.ts`，幂等 upsert（按 code/name 查重）。

### 影响范围

- **后端**：`scripts/seed/` 改造、新增 `system_bootstrap` schema。
- **前端**：无。
- **数据库**：新增 `system_bootstrap` 集合。
- **API**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0186_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| 2026-11-30 | `system_bootstrap` 增加 `defaultProviderId`；`seedTeamBots` 写入完整模型对象 + 渠道 `providerId` | — |

## 5. 备注

- 依赖：REQ-0187（worker）与 REQ-0188（前端）依赖本层的数据结构与集合。
