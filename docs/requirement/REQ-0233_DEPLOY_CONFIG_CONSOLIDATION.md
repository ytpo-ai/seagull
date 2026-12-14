# Requirement: REQ-0233_DEPLOY_CONFIG_CONSOLIDATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0233 |
| 所属 Feature | —（基础设施/部署） |
| 所属 Plan | [Seagull 基础设施命名统一与部署配置整合](../plan/SEAGULL_DEPLOY_CONFIG_CONSOLIDATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-84cd816d-0671-421a-ba88-414c6a9755fd |
| 关联 Commit | `8496b462` refactor(config): 统一 seagull 命名并整合 docker-compose 基础设施；`eb9f9766` chore(deploy): nginx 配置模板化并精简部署文档；`6bca910e` chore(docs): 部署指南改生产启动命令并清理废弃配置 |
| 状态 | done |
| 创建日期 | 2026-12-15 |
| 最后更新 | 2026-12-15 |

## 2. 需求描述

### 2.1 背景

项目更名后基础设施配置残留旧命名，docker-compose 分散、环境变量混乱、部署文档用开发命令、废弃模块变量未清理。

### 2.2 目标

统一 seagull 命名，合并单一 docker-compose，拆分基础设施密码与后端环境变量，生产化部署文档与 nginx 模板，清理废弃变量。

### 2.3 验收条件

- [x] 容器/网络/卷名统一 seagull，无 `harbin` 残留
- [x] 仅保留单一 `docker-compose.yml`
- [x] Redis 6380，`backend/.env` 与 `.env.example` 一致
- [x] 环境变量拆分 `deploy/.env`（基础设施密码）+ `app/backend/.env`（后端），密钥不入库
- [x] 部署文档生产化、nginx 模板化
- [x] 废弃环境变量清理（EI / Composio / Exa / OpenCode 等）

## 3. 技术方案摘要

基础设施编排统一到根 `docker-compose.yml`；密码经 `--env-file deploy/.env` 注入；后端变量以 `app/backend/.env.example` 为模板；部署文档见 `docs/DEPLOYMENT.md`；nginx 模板见 `deploy/nginx/seagull.conf.template`。

### 影响范围

- **后端**：WS 协议常量、Redis 默认端口、JWT issuer、工具类 env 引用
- **前端**：WS 协议判断
- **数据库**：无 schema 变更；Docker 卷重命名
- **API**：无对外接口变化

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0233_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 不涉及 `workspace/projects/deployment` 部署项目
- 文档不出现真实密码/密钥/服务器 IP/域名
