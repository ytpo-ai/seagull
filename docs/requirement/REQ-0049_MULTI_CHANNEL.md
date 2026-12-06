# Requirement: REQ-0049_MULTI_CHANNEL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-007 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_PROVIDER_MANAGEMENT_OPTIMIZATION_PLAN](../plan/MODEL_CHANNEL_PROVIDER_MANAGEMENT_OPTIMIZATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-11-12 |
| 最后更新 | 2026-11-12 |

## 2. 需求描述

### 2.1 背景

当前 `POST /api/providers/from-preset` 在 `providers.controller.ts` 中按 `presetKey` 查重：同一官方预设已开通即抛 CONFLICT。同时 `createFromPreset` 默认名复用 `preset.label`，会撞 `providers` 集合 `name` 唯一索引。二者叠加导致同一官方渠道（如 DeepSeek）无法用不同 API Key 开通多个渠道。

### 2.2 目标

同一官方预设支持开通多个渠道，不同 API Key 对应不同渠道。

### 2.3 验收条件

- [ ] 移除 `from-preset` 的 `presetKey` 冲突校验，重复开通不再报 CONFLICT
- [ ] 默认名去重：未指定名称且名称已存在时，自动追加后缀（如 `DeepSeek 2`、`DeepSeek 3`）
- [ ] 指定名称时仍校验名称唯一性（撞名报错提示）
- [ ] 同一预设可成功创建多个渠道，各自独立启停/编辑/删除

## 3. 技术方案摘要

### 影响范围

- **后端**：`providers.controller.ts`（删除 findByPresetKey 校验）、`providers.service.ts`（createFromPreset 名称去重）
- **前端**：无
- **数据库**：无变更（`presetKey` 保持非唯一索引）
- **API**：`POST /api/providers/from-preset` 语义变化

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0049_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- `findByPresetKey` 目前仅 `from-preset` 使用，删除无副作用；seed 脚本 `provider-seed.ts` 的 `findOne({ presetKey })` 不受影响（仅首次 seed 用）
