# Development: REQ-0153_CLEANUP_AISDK_DEPS_ENV

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0153_DEVELOPMENT |
| 关联 Requirement | [REQ-0153](../requirement/REQ-0153_CLEANUP_AISDK_DEPS_ENV.md) |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [LEGACY_LLM_PROVIDER_CLEANUP_PLAN](../plan/LEGACY_LLM_PROVIDER_CLEANUP_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-eb1c7070-286c-4b6e-b18e-0f9d72d59880 |
| 开发日期 | 2026-11-27 |
| 状态 | 已完成 |

## 2. 实现摘要

移除旧 LLM SDK 依赖与旧环境变量：

- `package.json` 移除 `ai`、`@ai-sdk/openai`、`@ai-sdk/anthropic`、`@ai-sdk/google`，`pnpm install` 更新 lockfile（`-9` 包）。
- `.env` / `.env.example` 删除 `LLM_PROVIDER_V2_ENABLED`、`LLM_PROVIDER_V2_PROVIDERS`、`LLM_PROVIDER_V2_MODELS`。

## 3. 代码改动点

### 后端 / 配置

| 文件 | 改动说明 |
|------|----------|
| `app/backend/package.json` | 移除 `ai` + 3 个 `@ai-sdk/*` 依赖 |
| `app/backend/pnpm-lock.yaml` | 同步移除对应包及 `@ai-sdk/{gateway,provider,provider-utils}` 传递依赖 |
| `app/backend/.env` / `.env.example` | 删除 `LLM_PROVIDER_V2_*` 三行 |

### 前端

无。

### 数据库 / Schema

无。

## 4. 验证结果

- [x] `pnpm install` 通过（lockfile 与 package.json 对齐）
- [x] `tsc -p tsconfig.json --noEmit` exit 0
- [x] `grep` 确认 `@ai-sdk/`、`from 'ai'`、`LLM_PROVIDER_V2_*` 在代码/依赖/配置零残留

## 5. 踩坑记录

- `ai`（Vercel AI SDK 核心，`generateText/streamText`）同样是 `AIV2Provider` 的依赖，需一并移除；移除后 `@ai-sdk/gateway` / `@ai-sdk/provider` / `@ai-sdk/provider-utils` 也随传递依赖被清掉。
- `pnpm exec` 会在 `package.json`/lockfile 不同步时触发前置 install，且无 TTY 会中断；改用 `./node_modules/.bin/tsc` 直接执行避开该前置校验。

## 6. 关联 Fix

无。
