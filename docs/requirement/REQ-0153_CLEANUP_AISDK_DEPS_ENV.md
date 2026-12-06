# Requirement: REQ-0153_CLEANUP_AISDK_DEPS_ENV

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0153 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [LEGACY_LLM_PROVIDER_CLEANUP](../plan/LEGACY_LLM_PROVIDER_CLEANUP_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-eb1c7070-286c-4b6e-b18e-0f9d72d59880 |
| 状态 | in-progress |
| 创建日期 | 2026-11-27 |
| 最后更新 | 2026-11-27 |

## 2. 需求描述

### 2.1 背景

`@ai-sdk/openai` / `@ai-sdk/anthropic` / `@ai-sdk/google` 仅被已废弃的 `AIV2Provider` 使用；`LLM_PROVIDER_V2_*` 环境变量是旧路径开关，删除旧代码后均应清理。

### 2.2 目标

移除旧 LLM SDK 依赖与旧环境变量，减少包体积与配置噪音。

### 2.3 验收条件

- [ ] `app/backend/package.json` 移除 `@ai-sdk/openai`、`@ai-sdk/anthropic`、`@ai-sdk/google`，lockfile 同步更新。
- [ ] `.env` / `.env.example` 删除 `LLM_PROVIDER_V2_ENABLED`、`LLM_PROVIDER_V2_PROVIDERS`、`LLM_PROVIDER_V2_MODELS`。
- [ ] `grep` 无 `@ai-sdk/`（代码与依赖）与 `LLM_PROVIDER_V2_*` 引用残留（历史文档除外）。

## 3. 技术方案摘要

1. `pnpm remove @ai-sdk/openai @ai-sdk/anthropic @ai-sdk/google`（在 `app/backend` 下），或手工编辑 `package.json` 后 `pnpm install`。
2. 编辑 `app/backend/.env`、`app/backend/.env.example` 删除三个 `LLM_PROVIDER_V2_*` 行。
3. 迁移脚本 `scripts/migrate/agent-model-provider.ts` 因数据回填未完成暂保留，待用户完成迁移后再归档/删除（不在本次强制范围）。

### 影响范围

- **后端**：`app/backend/package.json`、`pnpm-lock.yaml`。
- **配置**：`app/backend/.env`、`app/backend/.env.example`。
- **前端**：无。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0153_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- `pnpm-lock.yaml` 需重新生成以确保无 `@ai-sdk/*` 残留。
