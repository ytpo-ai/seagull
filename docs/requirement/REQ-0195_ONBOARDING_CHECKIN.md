# Requirement: REQ-0195_ONBOARDING_CHECKIN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0195 |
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

Onboarding 期间需要让用户体验「云端 → Rock 客户端任务下发」：用户完成 Rock 安装、初始化、部署 bot 与 seagull MCP 工具后，执行一条「Onboarding 打卡」任务，由 bot 调用打卡工具在系统完成打卡，并在概览页看到打卡结果。

### 2.2 目标

1. 新增内置「打卡」工具（`builtin.work.checkin.create`），bot 调用后写入一条打卡记录（bot 名 + 执行器 + 打卡时间）。
2. 新增打卡数据模型 + 概览页「Bot 打卡看板」（bot名 ｜ 执行器 ｜ 打卡时间）。
3. seed 一条「Onboarding 打卡」任务（任务池，不指定执行者），供 Rock 拉取执行。
4. 把 Onboarding 项目 + 打卡任务归入独立的「Onboarding 数据」引导步骤（第 5 步，团队模版完成后执行），撤销此前的静默 seed。
5. 引导完成后展示「引导工作总结页」，列出已完成的初始化事项，并提供「知晓，去登录」入口。

### 2.3 验收条件

- [ ] 内置工具 `builtin.work.checkin.create` 注册并可执行，写 `bot_checkins`（含 botName/executor/checkedInAt）。
- [ ] 概览页「Bot 打卡看板」展示 bot名/执行器/打卡时间。
- [ ] `app/data/seed/tasks.json` 存在，seed 幂等创建「Onboarding 打卡」任务（type=task、projectId=Onboarding、executorId 空）。
- [ ] bootstrap 新增第 5 步 `onboarding-data.init`（项目 + 任务），`roles-tools-bots` 不再静默 seed 项目；`manifest` 版本 3 → 4。
- [ ] Setup 向导完成全部步骤后展示总结页，「知晓，去登录」跳登录页。

## 3. 技术方案摘要

- **打卡工具**：`builtin-tool-catalog.ts` 新增条目 + `CheckinToolHandler`（`tools/builtin/checkin-tool-handler.service.ts`），dispatcher 路由；`authFree` 便于 bot 免授权调用。
- **数据模型**：新增 `bot-checkin.schema.ts`（collection `bot_checkins`：`id/agentId/botName/executor/note/checkedInAt`）。
- **读 API**：`DashboardController` 新增 `GET /dashboard/checkins`（`DashboardService.getCheckins`），概览页看板消费。
- **任务 seed**：`app/data/seed/tasks.json` + `task-seed-loader.ts`，按 `{ type, title }` 幂等 upsert 到 `work_items`，`projectSlug` 解析为项目 `_id`。
- **引导步骤重构**：`project-seed-loader` 返回项目 `_id` 映射；新增 `stepOnboardingDataInit`（项目 + 任务 + 写 ready/seedManifestVersion），`BOOTSTRAP_STEPS`/`BOOTSTRAP_COMMAND_TYPES`/worker 注册 `onboarding-data`。

### 影响范围

- **后端**：工具（catalog/handler/dispatcher/module）、`bot-checkin` schema、dashboard 读 API、任务 seed loader、bootstrap 步骤重构。
- **前端**：Setup 向导（新增第 5 步 + 总结页）、Dashboard 概览页看板。
- **数据库**：新增 `bot_checkins` 集合；`work_items` 复用现有 schema。
- **API**：新增 `GET /dashboard/checkins`（经既有 `/api/dashboard` 网关路由）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0195_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0186（seed 数据层）、REQ-0187（worker）、REQ-0188（前端向导）、REQ-0194（Onboarding 项目 seed，本项目将其归入独立「Onboarding 数据」步骤）。
- `manifest` 版本 3 → 4 会触发既有 `ready` 实例迁移，重走步骤并在第 5 步补种项目/任务。
