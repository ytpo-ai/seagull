# Requirement: REQ-0194_PROJECT_SEED_DATA

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0194 |
| 所属 Feature | [system/bootstrap](../feature/BOOTSTRAP.md) |
| 所属 Plan | [SYSTEM_BOOTSTRAP_SEED_PLAN](../plan/SYSTEM_BOOTSTRAP_SEED_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-e5defa54-ea46-465f-9ec9-be4d325c1b22 |
| 状态 | done |
| 创建日期 | 2026-11-30 |
| 最后更新 | 2026-11-30 |

## 2. 需求描述

### 2.1 背景

Seed 引导数据（`app/data/seed/`）已覆盖团队模版（roles/bot）、模型快照、渠道白名单，但缺少「项目」维度。为让团队在初始化后即可体验「云端 → Rock 客户端任务下发」，需要一个预置的示例项目（Onboarding）。

### 2.2 目标

在 seed 引导数据中新增项目数据：bootstrap 首次初始化/迁移时自动创建一个 Onboarding 示例项目，管理员为 bootstrap 创建的系统管理员（founder）。

### 2.3 验收条件

- [ ] `app/data/seed/projects.json` 存在，含 Onboarding 项目定义（name/slug/description + 管理员标记）。
- [ ] 新增 `project-seed-loader.ts`：读 JSON → 解析 founder 员工 id 作为 `adminIds` → 按 `slug` 幂等 upsert 到 `projects` 集合。
- [ ] `stepRolesToolsBotsInit` 完成后静默 seed 项目（不新增可见步骤、不新增 bootstrap 命令类型）。
- [ ] `manifest.json` 版本递增（2 → 3）并登记 `projects` bundle。

## 3. 技术方案摘要

- 新增 `app/data/seed/projects.json`（项目数组；管理员用 `adminRole=founder` 标记或字面 `adminIds` 数组）。
- 新增 `app/backend/scripts/bootstrap/project-seed-loader.ts`：`seedProjects(db)` 读取 JSON，按 `role=founder` 查 `u_employees` 解析管理员员工 id（成员=管理员），`slug` 用与 `ProjectsService.slugifyName` 一致的规则归一化后按 `slug` 幂等 upsert（无 slug 回退 `name`）。
- 在 `stepRolesToolsBotsInit` 内、团队角色/bot seed 之后调用 `seedProjects`，复用 `roles-tools-bots` 步骤状态，不新增步骤/命令类型/前端改动。

### 影响范围

- **后端**：`scripts/bootstrap/project-seed-loader.ts`（新增）+ `bootstrap-steps.ts`（接线）。
- **前端**：无（静默 seed，不新增步骤）。
- **数据库**：`projects` 集合（复用现有 schema，无 schema 变更）。
- **API**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0194_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0186（seed 数据层）与 REQ-0187（worker 执行链路）。
- `manifest` 版本 2 → 3 会触发既有 `ready` 实例进入 `migrating`，由 Setup 向导重走步骤并在 `roles-tools-bots` 步骤补种项目。
