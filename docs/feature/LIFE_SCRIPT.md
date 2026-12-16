# Feature: LifeScript 集成（Seagull 视角）

## 1. 功能定位

LifeScript（人生剧本）是 Seagull 平台孵化的独立项目，位于 `workspace/projects/life_script/`。本文档仅覆盖 Seagull 侧的集成改动，LifeScript 自身的功能文档见 [`workspace/projects/life_script/docs/feature/`](../../workspace/projects/life_script/docs/feature/)。

### Seagull 侧集成内容

| 集成点 | 说明 | 涉及模块 |
|--------|------|---------|
| Gateway 路由 | `/api/life-script/*` 代理到 `LIFE_SCRIPT_BASE_URL`（默认 :3101） | Gateway |
| 认证扩展 | ~~redirect-token 签发~~（已移除）；**Gateway 已不再验证 LifeScript LS JWT**（2026-11-12 起由 Project API Key `sk-proj-*` 取代） | Auth / Gateway |
| 前端跳转入口 | ~~Layout 侧边栏 "LifeScript" 外链~~（已移除） | Frontend |

> ⚠️ **已移除（2026-12-17）**：Seagull 已彻底下线「跳转登录」能力——`POST /api/auth/issue-redirect-token`、`POST /api/auth/issue-generic-redirect-token`（redirect-token 签发）与前端 LifeScript / 项目 `externalLink` 的 token 跳转均已删除，LifeScript 管理台改用本地登录。对应环境变量 `LIFE_SCRIPT_REDIRECT_TOKEN_TTL_SECONDS`、`LIFE_SCRIPT_REDIRECT_TOKEN_RATE_LIMIT_WINDOW_SECONDS`、`LIFE_SCRIPT_REDIRECT_TOKEN_RATE_LIMIT_MAX`、`VITE_LIFE_SCRIPT_ADMIN_URL` 已清理。Gateway `/api/life-script/*` 代理与 `LIFE_SCRIPT_BASE_URL` 保留（独立于跳转登录）。

## 2. 需求追溯表

### 2.1 Plan 追溯

| Plan | 说明 | 状态 |
|------|------|------|
| [LIFE_SCRIPT_ADMIN_INTEGRATION](../plan/LIFE_SCRIPT_ADMIN_INTEGRATION.md) | Seagull 侧集成改动 | completed |

### 2.2 Requirement 追溯

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-001 | Gateway 路由扩展 + path rewrite + 跳转入口 | [链接](../requirement/REQ-0041_GATEWAY_ROUTING.md) | completed |
| REQ-002 | Redirect-token 签发 + Gateway LS token 验证 | [链接](../requirement/REQ-0042_TOKEN_AUTH.md) | completed |

> ⚠️ REQ-002 中的 Gateway LS token 验证已被 Project API Key 取代（commit `3b3a5a2f`）；Seagull 侧不再读取 `LS_JWT_SECRET`。LifeScript 自身后端仍使用同名变量签验自己的 session token。

### 2.3 Development 追溯

| 需求 | 开发记录 | 状态 |
|------|----------|------|
| REQ-001 | [REQ-0041_DEVELOPMENT](../development/REQ-0041_DEVELOPMENT.md) | completed |
| REQ-002 | [REQ-0042_DEVELOPMENT](../development/REQ-0042_DEVELOPMENT.md) | completed |

## 3. 相关文档

| 类型 | 文档 |
|------|------|
| 技术设计 (Seagull 侧) | [LIFE_SCRIPT_GATEWAY_AUTH_EXTENSION_DESIGN](../technical/LIFE_SCRIPT_GATEWAY_AUTH_EXTENSION_DESIGN.md) |
| 技术设计 (LifeScript 侧) | [`workspace/projects/life_script/docs/technical/LIFE_SCRIPT_ADMIN_INTEGRATION_DESIGN.md`](../../workspace/projects/life_script/docs/technical/LIFE_SCRIPT_ADMIN_INTEGRATION_DESIGN.md) |
| LifeScript Feature 索引 | [`workspace/projects/life_script/docs/feature/INDEX.md`](../../workspace/projects/life_script/docs/feature/INDEX.md) |

## 4. 相关代码

| 文件 | 说明 |
|------|------|
| `app/backend/apps/gateway/src/gateway-proxy.service.ts` | 路由规则（新增 life-script） |
| `app/backend/apps/gateway/src/gateway-auth.guard.ts` | 白名单 + 网关鉴权（已移除 LS token 验证） |
| `app/backend/apps/gateway/src/main.ts` | CORS 配置 |
| `app/backend/src/modules/auth/auth.controller.ts` | ~~redirect-token 签发接口~~（已移除） |
| `app/backend/src/modules/auth/auth.service.ts` | ~~redirect-token Redis 存取~~（已移除） |
| `frontend/src/components/Layout.tsx` | ~~侧边栏跳转入口~~（已移除） |
