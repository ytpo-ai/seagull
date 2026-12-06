# Requirement: REQ-0046_API_LAYER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-004 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_ARCHITECTURE_REFACTOR_PLAN](../plan/MODEL_CHANNEL_ARCHITECTURE_REFACTOR_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-12 |
| 最后更新 | 2026-11-12 |

## 2. 需求描述

### 2.1 背景

引入 Provider 实体后需要对应的 CRUD API。Model 管理 API 需要适配 DB 实体变更。需要连通性测试端点验证渠道可用性。

### 2.2 目标

1. 实现 Provider CRUD API
2. 实现官方预设列表与一键开通 API
3. 实现渠道连通性测试 API（单模型 / 批量测试）
4. 实现渠道模型同步 API（从预设导入模型）
5. 适配 Model 管理 API 到 DB 实体

### 2.3 验收条件

- [ ] `GET /api/providers` — 渠道列表，Key 脱敏显示
- [ ] `GET /api/providers/:id` — 渠道详情
- [ ] `POST /api/providers` — 创建自定义渠道（含 Key 加密存储）
- [ ] `POST /api/providers/from-preset` — 从官方预设一键开通（自动导入模型）
- [ ] `PATCH /api/providers/:id` — 编辑渠道（名称/Key/类型/baseUrl/模型列表）
- [ ] `POST /api/providers/:id/disable` / `enable` — 启停渠道
- [ ] `DELETE /api/providers/:id` — 删除渠道
- [ ] `GET /api/providers/presets` — 获取官方预设列表
- [ ] `POST /api/providers/:id/test` — 单模型连通性测试
- [ ] `POST /api/providers/:id/sync-models` — 从预设同步缺失模型到模型库
- [ ] Model 管理 API 适配为从 DB 查询（不再依赖 `AVAILABLE_MODELS` 静态数组）
- [ ] 所有 API 响应不包含明文 API Key

## 3. 技术方案摘要

### Provider CRUD DTO

```typescript
// 创建自定义渠道
class CreateProviderDto {
  name: string;
  type: ProviderType;
  baseUrl: string;
  apiKey: string;           // 明文，后端加密后存储
  supportedModels: string[];
}

// 从预设创建
class CreateProviderFromPresetDto {
  presetKey: string;
  apiKey: string;
  name?: string;
  format?: string;          // 协议类型（多协议预设时指定）
  baseUrl?: string;         // 可覆盖默认 baseUrl
}

// 更新渠道
class UpdateProviderDto {
  name?: string;
  type?: ProviderType;
  baseUrl?: string;
  apiKey?: string;          // 可选，不传则不更新 Key
  supportedModels?: string[];
}

// 连通性测试
class TestProviderDto {
  modelId?: string;         // 可选，不传则用第一个支持模型
  message?: string;         // 可选测试消息
}
```

### 预设系统 API

```
GET /api/providers/presets
→ 返回 OFFICIAL_PRESETS 列表（不含 Key）
→ 每个预设含 formats、models 预览

POST /api/providers/from-preset
→ 输入 presetKey + apiKey
→ 创建 Provider + 导入预设模型到 agent_model_registry（如不存在）
→ 设置 Provider.supportedModels = 该预设所有模型 ID
→ 返回 Provider（Key 脱敏）

POST /api/providers/:id/sync-models
→ 根据 presetKey 查找预设 → 导入尚未在 DB 中的模型
→ 用于预设更新后补充新模型
```

### 连通性测试

```
POST /api/providers/:id/test
→ 解密 API Key
→ 通过 ProxyService 发送一个简单消息（如 "Hello"）
→ 验证响应成功（非超时、非认证错误）
→ 返回 { success, latencyMs, modelId, tokens? }
```

### 影响范围

- **后端**：
  - `apps/agents/src/modules/providers/providers.controller.ts`（新建）
  - `apps/agents/src/modules/providers/providers.service.ts`（新建）
  - `apps/agents/src/modules/providers/dto/`（新建）
  - `apps/agents/src/modules/models/model-management.controller.ts`（适配）
- **前端**：无（API 层变更，前端后续适配）
- **数据库**：providers collection 读写
- **API**：`/api/providers/*` 端点注册到 gateway 路由

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0046_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|------|------|
| — | — | — |

## 5. 备注

- API Key 在任何 API 响应中必须脱敏（仅返回 apiKeyHint）
- 创建渠道后需自动填充 supportedModels（从预设导入；自定义渠道由用户手动选择）
- 连通性测试超时建议 20s（deepseek 60s）
- Provider 模块注册到 agents app（`apps/agents/src/app.module.ts`）
- API 路由需同步注册到 gateway 代理路径
