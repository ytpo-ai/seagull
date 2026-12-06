# 开发记录：REQ-0036_ROCK_ONBOARDING_KEY

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0036_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

补上 D-035「装 Rock → 先要求添加 connector key」的 Rock 首次启动入口：Seagull 新增 key 解析端点，Rock 新增 `@rock/rock-onboarding` 插件（本地 key 持久化 + 加 key 面板 + 首次落地）。

## 2. 代码改动点

### Seagull（`app/backend/apps/agents/`）

| 文件 | 改动 |
|---|---|
| `connectors/gateway/connector-gateway.controller.ts` | 新增 `POST /v1/connectors/clients/resolve`（复用 `resolveClientByKey`） |

### Rock（`workspace/rock/packages/rock/rock-onboarding/`，新增包）

| 文件 | 改动 |
|---|---|
| `src/types.ts` | `ConnectorIdentity` / `ConnectorKeyRecord` |
| `src/service.ts` | `ConnectorKeyService`：key 校验 + 本地 JSON 持久化 + resolve |
| `src/index.ts` | host 插件：Remote `hasKey`/`getIdentity`/`addKey`，`keyPath`/`resolveUrl` 配置 |
| `src/client/*` | 「添加 connector key」面板（`Input`+`Button`+`Toast`）+ 首次落地（无 key → `selectPanel('rock-add-key')`） |

### 注册

- `tsconfig.base.json` / `tsconfig.host.json` / `tsconfig.client.json` 注册新包。
- `rock-app/package.json` 增加依赖；`rock-app/cordis.patch.yml` 挂载 `rock-onboarding`。

## 3. 验证

- Rock：`vitest` 2/2、`tsc -b` host+client 0 错误、`oxlint` 0 错误、`build:artifacts` 8 gate 全过（391 client artifacts）。
- Seagull：`tsc --noEmit` 0 错误、`eslint` 0 错误。

## 4. 待办

- 加 key 后自动打开专属助理会话 + 安装工具（依赖 REQ-010/011 会话入口）为下一步。
