# Requirement: CONNECTOR_REQ-013_ROCK_ONBOARDING_KEY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-013 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_ONBOARDING_BOT_MGMT_PLAN](../plan/ROCK_ONBOARDING_BOT_MGMT_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | done |
| 创建日期 | 2026-11-15 |
| 分支 | rock/connector-client（Rock）+ feat/connector-ui-key-claim（Seagull） |

## 2. 需求描述

### 2.1 背景

D-035 流程「装 Rock → 先要求添加 connector key → 加完专属助理引导」中，Rock 侧缺少「首次进入要求加 key」的入口；当前 Rock 启动直接落「概览」面板，身份靠 env 变量。

### 2.2 目标

1. Seagull 新增「用 key 解析身份」端点 `POST /v1/connectors/clients/resolve`。
2. Rock 首次启动（本地无 key）默认落地「添加 connector key」面板。
3. 员工粘贴 key → resolve → 本地存 `.rock/connector-key.json` → 切回概览。

### 2.3 验收条件

- [ ] 无 key 时 Rock 启动落在「添加 connector key」面板。
- [ ] 粘贴合法 key 后本地持久化 + 切回概览；非法 key 提示错误。

## 3. 技术方案摘要

- **Seagull**：`connector-gateway.controller.ts` 新增 `POST /v1/connectors/clients/resolve`（复用 `resolveClientByKey`）。
- **Rock**：新增 `@rock/rock-onboarding` 插件——host 侧 key 持久化 + resolve + Remote（`hasKey`/`getIdentity`/`addKey`）；client 侧「添加 key」面板 + 首次落地（无 key 时 `selectPanel('rock-add-key')`）。

### 影响范围

- **Seagull 后端**：`connector-gateway.controller.ts`。
- **Rock 仓库**：新增 `packages/rock/rock-onboarding/`；`rock-app/cordis.patch.yml` 挂载；`tsconfig.base/host/client.json` 注册；`rock-app/package.json` 依赖。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-013_DEVELOPMENT.md) | done |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 专属助理引导（加 key 后自动打开会话 + 安装工具）依赖 REQ-010/011，入口切换为下一步。
