# Requirement: REQ-0050_CUSTOM_MODEL_TEST

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-008 |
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

渠道的 `supportedModels` 由预设硬编码，无法手动增删；连通性测试 `POST /api/providers/:id/test` 是 stub，恒返回 `success: true`，未真实请求上游。用户需要：从已有 LLM 模型库筛选并添加/移除渠道支持的模型，并提供真实连通性测试。

### 2.2 目标

1. 渠道模型可自定义增删（从已有 LLM 列表筛选添加）
2. 提供真实连通性测试能力（真实请求上游并返回结果）

### 2.3 验收条件

- [ ] 后端 `testConnection` 真实调用上游（`ProxyService.chat`），成功返回 `{ success:true, message, latencyMs, tokens, modelId }`
- [ ] 测试失败（网络/鉴权/超时）返回 `{ success:false, message }`，不抛 500
- [ ] 前端编辑抽屉内可查看当前渠道支持模型列表并移除
- [ ] 前端可从 LLM 模型库搜索/筛选并添加模型到渠道
- [ ] 保存时提交完整 `supportedModels` 数组
- [ ] 手动创建渠道支持模型选择（多选）

## 3. 技术方案摘要

- **后端**：`ProviderModule` 引入 `ProxyModule`；`ProvidersService.testConnection(id, modelId, message)` 按 modelId 从 `model_registry` 解析上游模型名，调 `ProxyService.chat`（`maxTokens` 极小、简单 ping），带超时兜底
- **前端**：复用 `modelService.getAvailableModels()` 作为模型库数据源，按 provider/关键词筛选；抽屉内维护已选 `supportedModels`

### 影响范围

- **后端**：`provider.module.ts`、`providers.service.ts`、`providers.controller.ts`
- **前端**：`pages/Providers.tsx`（编辑抽屉 + 手动创建模型选择）
- **数据库**：无变更
- **API**：`POST /api/providers/:id/test` 返回结构变化（真实结果）

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0050_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 模型库中 `id` 与上游 `model` 名可能不一致（如 mistral-large → mistral-large-latest），测试前需经 `model_registry` 解析
- 真实测试需设置超时，避免上游无响应拖垮请求
