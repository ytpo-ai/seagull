# Development: REQ-0187_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0187_DEVELOPMENT |
| 关联 Requirement | [REQ-0187](../requirement/REQ-0187_BOOTSTRAP_WORKER_API.md) |
| 所属 Feature | [system/bootstrap](../feature/BOOTSTRAP.md) |
| 所属 Plan | [SYSTEM_BOOTSTRAP_SEED_PLAN](../plan/SYSTEM_BOOTSTRAP_SEED_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-77959d4e-5c3e-48e2-b6c8-237ca62b5f50 |
| 开发日期 | 2026-11-29 |
| 状态 | 已完成 |

## 2. 实现摘要

新增独立常驻 bootstrap worker（Redis 队列消费）与后端状态检测 API，实现「前端下发 → 异步执行 → 状态回推」链路：worker `brpop` 消费 `bootstrap:command:queue`，按 `commandType` 分发到 4 个分步执行器，幂等去重 + 重试 + 死信 + 进度回推；gateway 暴露 `GET /api/bootstrap/status`（三态判定）与 `POST /api/bootstrap/commands`（下发命令）。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/libs/common/src/bootstrap.constants.ts` | Redis key、命令类型、状态/步骤枚举、`resolveBootstrapStatus` 三态纯函数。 |
| `app/backend/libs/common/src/index.ts` | 导出 bootstrap.constants。 |
| `app/backend/scripts/bootstrap/bootstrap-state.ts` | manifest 版本读取 + `system_bootstrap` 读写 + 管理员判断。 |
| `app/backend/scripts/bootstrap/bootstrap-steps.ts` | 4 个步骤：admin.init（建管理员）、channels.init（Provider 预设+默认模型）、models.init（模型快照导入）、roles-tools-bots.init（内置工具+团队角色+半成品 bot，完成后置 ready）。 |
| `app/backend/scripts/bootstrap/bootstrap-worker.ts` | 独立常驻进程：消费/分发/去重/重试/死信/进度。 |
| `app/backend/apps/gateway/src/bootstrap.service.ts` | 状态检测（含 steps/defaultModelId）+ 命令下发。 |
| `app/backend/apps/gateway/src/bootstrap.controller.ts` | `GET /api/bootstrap/status` + `POST /api/bootstrap/commands`（公开，无鉴权）。 |
| `app/backend/apps/gateway/src/app.module.ts` | 引入 InfraModule、注册 SystemBootstrap schema、BootstrapController/Service。 |
| `app/backend/package.json` | 新增 `bootstrap:worker` 脚本。 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 读写 `system_bootstrap` | worker 步骤写 steps/status/seedManifestVersion/defaultModelId/installedTeamTemplate。 |

## 4. 验证结果

- [x] TypeScript 语法加载通过（`ts-node --transpile-only` 加载 worker/steps/state 链）
- [x] 后端编译通过（`nest build gateway`）
- [ ] 端到端命令执行（依赖本机 Mongo/Redis，未执行，留待联调）

## 5. 踩坑记录

- `seedBuiltinTools`（builtin-tool-seed.ts）自管 `mongoose.connect/disconnect`，无法直接复用同一连接；worker 各步骤改为「每步自管连接」，避免与 worker 常驻连接冲突。
- worker 使用 Nest 的 `@Injectable RedisService`，独立进程需先 `import 'reflect-metadata'`，否则 `@Injectable()` 装饰器缺 `Reflect.defineMetadata`。
- 初始化完成态必须显式写 `status='ready'` + `seedManifestVersion`，否则「已建 admin + 无版本号」会被三态判定误判为 ready。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
