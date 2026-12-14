# Plan: Seagull 基础设施命名统一与部署配置整合

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0298 |
| 所属 Feature | —（基础设施/部署，无独立 feature 文档） |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-84cd816d-0671-421a-ba88-414c6a9755fd |
| 关联 Commit | `8496b462` refactor(config): 统一 seagull 命名并整合 docker-compose 基础设施；`eb9f9766` chore(deploy): nginx 配置模板化并精简部署文档；`6bca910e` chore(docs): 部署指南改生产启动命令并清理废弃配置 |
| 状态 | done |
| 优先级 | medium |
| 创建日期 | 2026-12-15 |

## 2. 背景

项目由旧代号更名为 seagull 后，基础设施与部署配置仍残留旧命名与历史包袱：

- docker-compose 容器/网络名沿用 `harbin-*`；
- 同时存在两份 compose 文件（主文件 + 独立基础设施文件），Redis 端口、卷名不一致；
- 环境变量散落在根 `.env`、`.env.seagull`、`backend/.env` 多处；
- 部署文档混用 development 启动命令；
- 残留已下线模块（Engineering Intelligence 等）的环境变量与历史域名部署文档。

## 3. 目标

统一 seagull 命名、合并为单一 docker-compose、重构环境变量体系（基础设施密码与后端变量分离）、完善生产部署文档与 nginx 模板、清理废弃环境变量。

## 4. 执行步骤

1. [x] docker-compose：容器/网络/卷名 `harbin-*` → `seagull-*`，Redis 重映射 6380，密码改为变量注入，删除独立 compose 文件
2. [x] 源码与文档全量 `harbin`/`Harbin` → `seagull`/`Seagull`（WS 协议、JWT issuer、日志目录等）
3. [x] 环境变量重构：新增 `deploy/.env`（基础设施密码）+ `deploy/.env.example`，迁移根 `.env`，后端 `backend/.env` 独立保留
4. [x] Redis 端口 6379 → 6380（源码默认值、脚本、文档、.env 同步）
5. [x] 部署文档 `docs/DEPLOYMENT.md` 改为生产启动命令；nginx 站点配置模板化（文件名去域名、root 修正）
6. [x] 清理不再使用的环境变量（EI / Composio / Exa / OpenCode 等），删除历史域名部署文档

## 5. 文件级实施指导

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `docker-compose.yml` | 容器/网络/卷名统一 seagull；Redis 6380；密码 `${SEAGULL_*}` 变量化 | 单一基础设施编排 | `docker compose config` 通过 |
| `docker-compose.seagull.yml` | 删除（并入主文件） | — | 文件已删除 |
| `app/backend/libs/infra/src/ws-message.types.ts` 等 | `harbin.ws.v1` → `seagull.ws.v1` | `WS_PROTOCOL_VERSION` 常量 | 前后端一致 |
| `app/backend/src/config/redis.config.ts` 等 | Redis 默认端口 6379 → 6380 | `DEFAULT_REDIS_URL` | 无硬编码 6379 |
| `deploy/.env` + `deploy/.env.example` | 基础设施密码集中；密钥不入库 | `SEAGULL_*` / `MEM0_*` | 密码经 env 注入 |
| `docs/DEPLOYMENT.md` | 生产 build + node dist + nohup 启动 | — | 无 development 命令残留 |
| `deploy/nginx/seagull.conf.template` | 模板化（server_name 占位、root 修正） | — | 无硬编码域名 |
| `app/backend/.env` | 删除废弃变量 | — | 无 EI/Composio/Exa/OpenCode 残留 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0233 | 基础设施命名统一与部署配置整合 | [REQ-0233_DEPLOY_CONFIG_CONSOLIDATION.md](../requirement/REQ-0233_DEPLOY_CONFIG_CONSOLIDATION.md) | done |

## 7. 关键影响点

- **后端**：WS 协议版本常量、Redis 默认端口、JWT issuer、若干工具类 env 引用
- **前端**：WS 协议判断（`harbin.ws.v1` → `seagull.ws.v1`）
- **数据库**：无 schema 变更；Docker 卷重命名为 `seagull_*`（旧卷弃用）
- **API**：无对外接口变化
- **文档**：README、DEPLOYMENT、plan/requirement/development/technical 等全量更新

## 8. 风险与依赖

- WS 协议字符串变更需前后端同步部署，否则旧协议消息被判定拦截
- Docker 卷重命名会弃用旧数据卷，迁移需手动 `docker volume` 处理
- 部分废弃 env 变量（OpenCode/Composio/Exa）仍有代码引用，其对应 service 是否下线需另行确认

## 9. 备注

- 本次不涉及 `workspace/projects/deployment` 部署项目的改动，其配置单独维护
- 文档一律不出现真实密码/密钥/服务器 IP/域名
