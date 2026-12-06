# Requirement: REQ-0124_LLM_PROTOCOL_ENDPOINTS

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0124 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN](../plan/LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-11-23 |
| 最后更新 | 2026-12-02 |

## 2. 需求描述

### 2.1 背景

渠道（Provider）当前 `type`（`openai-compatible / anthropic / gemini`）是单值，`baseUrl` 单值，无法表达「同一渠道支持多种 wire 协议、每种协议一个上游 baseUrl」。要支持协议下放到 agent bot，先要让渠道能声明多协议 endpoints。

### 2.2 目标

1. 定义 `WireProtocol` 枚举：`anthropic-messages / openai-responses / chat-completions`。
2. `Provider` 从 `type` + `baseUrl` 演进为 `endpoints: Record<WireProtocol, { baseUrl }>`。
3. 存量渠道迁移（`type`+`baseUrl` → 默认协议 endpoint）。

### 2.3 验收条件

- [x] `WireProtocol` 枚举在 `libs/contracts` 定义并全局引用。
- [x] `Provider` schema 支持多协议 `endpoints`；`create/update` DTO 支持按协议配 baseUrl。
- [x] 存量 `type`+`baseUrl` 数据可迁移（迁移脚本或双读兼容）。
- [x] 渠道管理前端支持「按协议配置 baseUrl」。

## 3. 技术方案摘要

详见 [技术设计](../technical/LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD) §1.1/§1.2。

### 影响范围

- **后端**：`libs/contracts`（枚举）、`provider.schema.ts`、`providers` module（dto/service/official-presets 收口 `formats` → `endpoints`）。
- **前端**：渠道管理页（协议 → baseUrl 多组编辑）。
- **数据库**：`providers` collection 演进。
- **API**：Provider CRUD 端点字段变更。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0124_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 与 `MODEL_CHANNEL_ARCHITECTURE_REFACTOR_PLAN.md`（REQ-0043~0048）演进关系：本需求在其 Provider 实体基础上，把单 `type` 升级为多协议 `endpoints`。
- `official-presets.ts` 已有 `formats: ['openai-compatible']` 数组雏形，本需求将其收口为 `endpoints`。
- **已落地（2026-12-02 核对）**：数据层（`libs/contracts` 的 `WireProtocol`/`ProviderEndpoints`/`resolveProviderEndpoints`/`endpointsFromProviderTypes`/`PROVIDER_TYPE_TO_WIRE_PROTOCOL`）、`provider.schema.endpoints`、bootstrap 的 `normalizeEndpoints`/`deriveProviderTypeAndBaseUrl`、渠道管理前端按协议配 baseUrl（REQ-0129/0138/0143）均已实现；全协议直通已复用 `resolveProviderEndpoints` 出站路由。
