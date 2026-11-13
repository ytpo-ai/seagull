# 架构设计文档（微服务现状）

## 系统总览

当前系统为前后端分离 + 后端 Nest Monorepo 多应用架构。

```text
Frontend (React + TS)
        |
        | HTTP / WebSocket
        v
Gateway (3100)
   |
   +------------------------------> Agents Service (3002)
   |                                   |
   |                                   +--> Redis Pub/Sub
   |
   +------------------------------> Channel Service (3006)
   |                                   |
   |                                   +--> 消息通道聚合（飞书等）
   |
   +------------------------------> Legacy Service (3001)
   |                                   |
   |                                   +--> MongoDB
   |
   +------------------------------> LifeScript Service (3101, 外部独立部署)

WebSocket Service (3003) <------------- Redis Pub/Sub
```

## Monorepo 应用边界

后端应用定义见 `app/backend/nest-cli.json`，当前包含 5 个应用：

- `legacy`（`app/backend/src`）
  - 承载尚未拆分的历史业务模块（auth / hr / employees / meetings / message-center / projects / scheduler / api-keys / invitations / operation-logs 等）。
  - 端口默认 `3001`，全局前缀 `/api`。
- `gateway`（`app/backend/apps/gateway`）
  - 统一入口、鉴权、请求签名、路由分发、操作日志落库。
  - 端口默认 `3100`。
- `agents`（`app/backend/apps/agents`）
  - 承载 Agent/Tools/Models/Providers/Skills/Memos/Runtime/Prompt-Registry/Inner-Message 等核心执行能力。
  - 端口默认 `3002`，全局前缀 `/api`。
- `ws`（`app/backend/apps/ws`）
  - WebSocket 网关，订阅 Redis channel 并转发给前端。
  - 端口默认 `3003`，WS 路径 `/ws`（HTTP 服务器上）。
- `channel`（`app/backend/apps/channel`）
  - 消息通道服务，聚合多平台消息（飞书等）并转发至消息中心。
  - 端口默认 `3006`，全局前缀 `/api`。

> 注：`life-script`（八字分析预测孵化项目）为独立外部服务，不在本 monorepo 内，由 Gateway 以 `LIFE_SCRIPT_BASE_URL`（默认 `http://localhost:3101`）转发。

## Gateway 分流策略

实现位置：`app/backend/apps/gateway/src/gateway-proxy.service.ts`

- `/api/agents/**` -> `AGENTS_SERVICE_URL`（默认 `http://localhost:3002`）
- `/api/tools/**` -> `AGENTS_SERVICE_URL`
- `/api/skills/**` -> `AGENTS_SERVICE_URL`
- `/api/memos/**` -> `AGENTS_SERVICE_URL`
- `/api/models/**` -> `AGENTS_SERVICE_URL`
- `/api/model-management/**` -> `AGENTS_SERVICE_URL`
- `/api/providers/**` -> `AGENTS_SERVICE_URL`
- `/api/usage/**` -> `AGENTS_SERVICE_URL`
- `/api/prompt-registry/**` -> `AGENTS_SERVICE_URL`
- `/api/agent-action-logs/**` -> `AGENTS_SERVICE_URL`
- `/api/inner-messages/**` -> `AGENTS_SERVICE_URL`
- `/api/inner-message-subscriptions/**` -> `AGENTS_SERVICE_URL`
- `/api/message-center/inner-messages/**` -> `AGENTS_SERVICE_URL`
- `/api/life-script/**` -> `LIFE_SCRIPT_BASE_URL`（默认 `http://localhost:3101`）
- 其余 `/api/**` -> `LEGACY_SERVICE_URL`（默认 `http://localhost:3001`）

## 服务间安全模型

Gateway 为下游服务附加内部签名上下文：

- `x-user-context`: base64url 编码后的用户上下文
- `x-user-signature`: 基于 `INTERNAL_CONTEXT_SECRET` 的 HMAC 签名

Agents 等下游服务只信任 Gateway 签名上下文，不直接信任前端自带身份头。

## 运行端口与启动方式

默认端口：

- Frontend: `3000`
- Gateway: `3100`
- Agents: `3002`
- WS: `3003`
- Legacy: `3001`
- Channel: `3006`
- LifeScript（外部）: `3101`

常用命令（根目录）：

```bash
npm run dev                          # 前端 + 后端主流程
```

后端单服务命令（`app/backend/package.json`）：

```bash
npm run start:gateway -- --watch
npm run start:agents -- --watch
npm run start:ws -- --watch
npm run start:legacy -- --watch # legacy
npm run start:channel -- --watch

# 说明：开发态修改代码后通常会自动生效，不用重启服务；仅在服务报错后再重启对应服务。
```

## 前端架构入口

前端仍为单应用（`app/frontend/`），通过路由承载各业务能力，未拆分独立前端工程。

主要目录：

- `frontend/src/pages`：页面路由（Dashboard/Agents/AgentDetail/Meetings/Projects/Scheduler/PromptRegistry/Skills/Memos/MessageCenter/Usage 等）
- `frontend/src/services`：API 服务封装
- `frontend/src/components`：通用 UI 组件
- `frontend/src/stores`：Zustand 状态管理

## 数据与事件通道

- 业务数据主存储：MongoDB（各服务通过 Mongoose 访问）
- 实时事件总线：Redis Pub/Sub
  - Agents/Legacy 发布事件（如会议、流式输出、消息中心通知）
  - WS 服务订阅后推送到前端 channel

## 模块状态说明

- `organization` 与 `governance` 功能模块已在当前版本下线，文档中仅保留历史/迁移语义，不作为当前可用主流程能力。
- 研发智能（EI）、计划编排（orchestration）、讨论空间（discussion）、技能市场（skill-market）、UI 管理（ui-management）模块已于 2026-10-28 删除，相关文档归档至各 `docs/*/archived/` 目录。

## 相关文档

- 微服务迁移细节：`docs/architecture/MICROSERVICES_MIGRATION.md`
- 自我进化专题（已归档）：`docs/architecture/archived/self-evolution/README.md`

---

**架构版本**: v4（5 服务）
**最后更新**: 2026-11-13
