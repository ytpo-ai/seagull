# Plan: 模型接入渠道化架构改造

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [AGENT_MG](../feature/AGENT_MG.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | critical |
| 创建日期 | 2026-11-12 |

## 2. 背景

Seagull 当前的模型接入方式是将模型列表静态定义在 `AVAILABLE_MODELS` 数组中，API Key 通过系统环境变量注入，调用链为 `Agent → ModelService → V1/V2 Provider(SDK直连) → 上游 API`。

缺少以下能力：
- **渠道（Provider）作为独立实体管理**：渠道没有 CRUD、启用/禁用、独立的加密 Key 存储
- **协议适配层**：不同厂商的请求格式差异由各自 SDK 处理，缺乏统一的代理/适配层
- **扩展性**：新增渠道需改代码重新部署

参考 [team-llm-gateway](https://github.com/...) 的渠道管理模式进行架构改造。

## 3. 目标

将模型接入从"静态配置 + SDK 直连"改造为"渠道化管理 + 代理层 + 协议适配"架构：

1. **渠道实体化**：引入 Provider 实体，支持 CRUD、官方预设一键开通、自定义渠道
2. **代理层**：统一请求代理与协议适配（OpenAI-compatible / Anthropic / Gemini）
3. **Agent 绑定**：Agent 模型配置中 `provider` 字段改为 `providerId`（引用 Channel）
4. **Key 共存**：渠道 Key 为默认使用方式，Agent 级自定义 Key 可覆盖
5. **定价灵活**：支持渠道级别覆盖模型定价

**不做的**：
- ❌ 多通道自动 Fallback 路由（用户手动选择渠道）
- ❌ 策略配置 PolicySet（模型暂不受 token 约束）

## 4. 执行步骤

1. [x] **数据层**：新建 Provider schema/module + Model schema 演进 + 官方预设定义 + 种子数据
2. [x] **代理层**：新建 ProxyService + Adapter 工厂（OpenAI-compatible / Anthropic / Gemini）+ SSE 流式转换器
3. [x] **服务层**：重写 ModelService（渠道驱动调用）+ Agent executor 迁移 `provider`→`providerId` + 保留自定义 Key 覆盖
4. [x] **API 层**：Provider CRUD API + 预设列表/一键开通 + 连通性测试 + Model API 适配 DB 实体
5. [x] **前端**：渠道管理页面（列表/创建/编辑/测试）+ 模型管理页调整 + Agent provider 改为渠道选择器
6. [x] **清理与迁移**：标记 V1/V2 Provider deprecated + 数据迁移脚本 + 存量兼容 + 测试验证

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-001 | 数据层：Provider 实体 + Model 演进 + 官方预设 | [链接](../requirement/MODEL_CHANNEL_REQ-001_DATA_LAYER.md) | draft |
| REQ-002 | 代理层：ProxyService + Adapter 工厂 + SSE 流式 | [链接](../requirement/MODEL_CHANNEL_REQ-002_PROXY_LAYER.md) | draft |
| REQ-003 | 服务层：ModelService 重写 + Agent executor 迁移 | [链接](../requirement/MODEL_CHANNEL_REQ-003_SERVICE_LAYER.md) | draft |
| REQ-004 | API 层：Provider CRUD + 预设 + 连通性测试 | [链接](../requirement/MODEL_CHANNEL_REQ-004_API_LAYER.md) | draft |
| REQ-005 | 前端：渠道管理 + 模型页调整 + Agent provider 选择器 | [链接](../requirement/MODEL_CHANNEL_REQ-005_FRONTEND.md) | draft |
| REQ-006 | 清理与迁移：废弃旧代码 + 数据迁移 + 存量兼容 | [链接](../requirement/MODEL_CHANNEL_REQ-006_CLEANUP.md) | draft |

## 6. 关键影响点

- **后端**：apps/agents 新增 providers/proxy 模块；重写 model.service；修改 agent.schema/agent-executor；废弃 libs/models/v1 和 aiv2-provider
- **前端**：新增渠道管理页面；修改模型管理页；Agent 创建/编辑表单 provider 字段改为渠道选择器
- **数据库**：新增 `providers` collection；`agent_model_registry` 演进为统一模型表；`agents.model.provider` 改为 `agents.model.providerId`
- **API**：新增 `/providers/*` 端点；调整 `/model-management/*` 端点
- **类型/契约**：`libs/contracts/src/model.types.ts` 中 AIModel.provider → providerId
- **文档**：更新 function docs（AGENT_MG.md），新增 technical docs

## 7. 风险与依赖

- **存量兼容**：现有 Agent 文档中 `model.provider` 是字符串枚举值，需要迁移脚本或双读兼容期
- **V1/V2 Provider 废弃**：建议先标记 deprecated + feature flag，观察稳定后再删除
- **定价体系**：model_registry 的 cost 字段为基础定价；渠道 multiplier 为后续扩展点
- **测试覆盖**：代理层涉及真实网络请求，需 Mock 上游 API 做集成测试
- **加密 Key 迁移**：渠道使用 AES-256-GCM 加密（与现有 `EncryptionUtil` 的 AES-256-GCM + scrypt 方案一致），但格式可能有差异，需统一

## 8. 技术架构概览

```
改造前：
  Agent → ModelService → V1/V2 Provider(SDK直连) → 上游 API

改造后：
  Agent → ModelService → ProxyService → Adapter(fetch) → 上游 API
              ↓                        ↓
        查 Model + Provider      解密 Key + 组装请求

新增实体：
  Provider (providers)
    - name, type, baseUrl, apiKeyCiphertext, supportedModels[]
    - 官方预设: openai/anthropic/deepseek/qwen/moonshot/zhipu/...
    
  Model (agent_model_registry 演进)
    - modelId, displayName, category, model, maxTokens, cost...
    - ↓ category 字段替代原有 provider 枚举的分类含义

Agent 模型配置变更：
  model.provider: 'openai'        → model.providerId: '<ObjectId>'
  model.id/model.model/maxTokens  → 保持不变
```

## 9. 备注

- 本次改造参考 [team-llm-gateway](../../../limountain/team-llm-gateway/) 的渠道管理设计，但做以下简化：
  - 不做多通道 Fallback（用户手动选择渠道）
  - 不做 PolicySet 策略配置
  - 不做电路熔断（ProviderUsageService）
- 代理层采用 GateWay 式的适配器模式（原生 fetch + 协议适配），替代现有的 Vercel AI SDK 直连方案