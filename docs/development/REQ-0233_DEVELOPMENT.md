# Development: REQ-0233_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0233_DEVELOPMENT |
| 关联 Requirement | [REQ-0233_DEPLOY_CONFIG_CONSOLIDATION](../requirement/REQ-0233_DEPLOY_CONFIG_CONSOLIDATION.md) |
| 所属 Feature | —（基础设施/部署） |
| 所属 Plan | [Seagull 基础设施命名统一与部署配置整合](../plan/SEAGULL_DEPLOY_CONFIG_CONSOLIDATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-84cd816d-0671-421a-ba88-414c6a9755fd |
| 开发日期 | 2026-12-15 |
| 状态 | 已完成 |

## 2. Commit 记录

| Commit | 说明 |
|--------|------|
| `8496b462` | refactor(config): 统一 seagull 命名并整合 docker-compose 基础设施 |
| `eb9f9766` | chore(deploy): nginx 配置模板化并精简部署文档 |
| `6bca910e` | chore(docs): 部署指南改生产启动命令并清理废弃配置 |

## 3. 实现摘要

- 基础设施：合并为单一 `docker-compose.yml`，容器/网络/卷名统一 `seagull-*`，Redis 重映射 6380，密码经 `--env-file deploy/.env` 注入。
- 命名统一：源码与文档全量 `harbin`/`Harbin` → `seagull`/`Seagull`（含 WS 协议 `seagull.ws.v1`、JWT issuer、日志目录）。
- 环境变量：新增 `deploy/.env`（基础设施密码）+ `deploy/.env.example`，后端 `app/backend/.env` 独立保留；清理 EI/Composio/Exa/OpenCode 等废弃变量。
- 部署文档：`docs/DEPLOYMENT.md` 改为生产启动命令（build + node dist + nohup）；nginx 配置模板化；删除历史域名部署文档。

## 4. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/libs/infra/src/ws-message.types.ts` | `WS_PROTOCOL_VERSION` 常量 `harbin.ws.v1` → `seagull.ws.v1` |
| `app/backend/src/config/redis.config.ts` | Redis 默认 URL/端口 6379 → 6380 |
| `app/backend/libs/infra/src/redis.service.ts` | Redis 默认端口 6379 → 6380 |
| `app/backend/scripts/shared/env-loader.ts` | Redis 默认端口 6379 → 6380 |
| `app/backend/apps/agents/src/modules/opencode/opencode-execution.service.ts` | 注释 harbin → seagull |
| `app/backend/.env` | 删除废弃变量；Redis 端口 6380；issuer 改 seagull |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/components/Layout.tsx` | WS 协议判断 `harbin.ws.v1` → `seagull.ws.v1` |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 无 schema 变更 | Docker 卷重命名为 `seagull_*`（旧卷弃用） |

## 5. 验证结果

- [x] `docker compose config` 校验通过
- [x] 全仓库无 `harbin` 残留（源码/文档，排除第三方与构建产物）
- [x] 部署文档无 development 启动命令残留
- [x] 无真实密码/密钥/服务器 IP/域名暴露于文档

## 6. 踩坑记录

- WS 协议字符串是前后端共享的线上契约，需两端同步改动。
- Docker 卷重命名会让旧数据卷失联，需在部署前规划卷迁移。
- `number.reserve` 工具序列与 `_INDEX.md` 编号不同步，文档登记以 `_INDEX.md` 全局编号为准。

## 7. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
