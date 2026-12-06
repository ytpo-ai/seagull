# Requirement: REQ-0187_BOOTSTRAP_WORKER_API

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0187 |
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

初始化执行需要「前端下发 → 后端异步执行 → 状态回推」的链路，且执行体需独立常驻，避免长任务阻塞请求。

### 2.2 目标

新增独立常驻 bootstrap worker（Redis 消息触发）+ 后端状态检测 API，实现三态判定与分步初始化执行。

### 2.3 验收条件

- [ ] `scripts/bootstrap/bootstrap-worker.ts` 作为独立进程常驻，`brpop` 消费 `bootstrap:command:queue`。
- [ ] 支持分步命令：`admin.init` / `channels.init`（含默认模型选择）/ `models.init` / `roles-tools-bots.init`。
- [ ] 执行结果写入 `system_bootstrap`（status / seedManifestVersion / defaultModelId / steps）。
- [ ] 进度通过 `bootstrap:progress` 发布；幂等 + 重试 + 死信。
- [ ] `GET /api/bootstrap/status` 返回三态（uninitialized / migration_needed / ready）。
- [ ] `POST /api/bootstrap/commands` 下发初始化指令到 Redis 队列。
- [ ] 启动检测逻辑：无 admin 且无 bootstrap 记录 → uninitialized；记录存在但 manifest 版本落后 → migration_needed。

## 3. 技术方案摘要

- worker 复用 `memo-write-command-consumer.service.ts` 的 `brpop` + dedup + 重试/死信 + result channel 范式，但作为**独立 ts-node 常驻进程**（非 Nest 上下文）运行，自连 Mongo + Redis（`shared/env-loader`）。
- 状态检测逻辑放 gateway（或 worker 内），暴露 `GET /api/bootstrap/status`；`POST /api/bootstrap/commands` 由 gateway 提供，写入 Redis list。
- 半成品 bot 模型绑定规则：`channels.init` 记录默认模型 `defaultModelId` 与渠道 `defaultProviderId`（`agent_providers._id`）后，`roles-tools-bots.init` 从模型库解析完整模型对象（id/name/provider/model/maxTokens/temperature/topP）并绑定渠道 `providerId`；未选渠道则 bot `model` 留空。

### 影响范围

- **后端**：新增 `scripts/bootstrap/` worker + 步骤实现；gateway 新增 status/commands API。
- **前端**：无（对接在 REQ-0188）。
- **数据库**：读写 `system_bootstrap`。
- **API**：`GET /api/bootstrap/status`、`POST /api/bootstrap/commands`。
- **部署**：新增常驻 worker 进程（compose/pm2/reload.sh）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0187_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| 2026-11-30 | 团队 bot 仅写入裸 `model.id`、未绑定渠道 `providerId`，导致模型设置展示为空 | — |

## 5. 备注

- 依赖 REQ-0186（数据层 + `system_bootstrap` 集合 + 加载器）。
