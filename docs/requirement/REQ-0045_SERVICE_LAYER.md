# Requirement: REQ-0045_SERVICE_LAYER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-003 |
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

当前 ModelService 基于 `provider` 字符串 switch-case 创建 V1/V2 Provider 实例。改造后需改为从渠道（Provider）获取连接配置，通过代理层统一调用。同时 Agent executor 中 `agent.model.provider` 改为 `agent.model.providerId`。

### 2.2 目标

1. 重写 ModelService：从渠道配置驱动调用（查 Provider → 解密 Key → ProxyService）
2. 保留 Agent 自定义 API Key 覆盖逻辑（agent.apiKeyId 覆盖渠道 Key）
3. 修改 Agent schema：`model.provider: string` → `model.providerId: string`
4. 修改 Agent executor 相关代码：provider → providerId
5. 修改 `libs/contracts` 和 `frontend/src/types` 中的 AIModel 类型定义

### 2.3 验收条件

- [ ] ModelService.chat(modelId, providerId, messages) 可从渠道获取配置并通过 ProxyService 调用
- [ ] Agent 有 apiKeyId 时使用自定义 Key，无 apiKeyId 时使用渠道 Key
- [ ] Agent schema 中 model 对象 `provider` 字段移除，新增 `providerId` 字段
- [ ] Agent executor 执行链路 `provider` 引用全部改为 `providerId`
- [ ] Agent 创建/编辑时 model 配置写入 `providerId`
- [ ] `AIModel.provider` 类型从字符串联合类型改为 `providerId: string`
- [ ] ModelService 保留 `ensureProviderWithKey()` 接口兼容性（内部改为渠道驱动）

## 3. 技术方案摘要

### AIModel 类型变更

```typescript
// 改造前
interface AIModel {
  provider: 'openai' | 'anthropic' | 'google' | ...;
  // ...
}

// 改造后
interface AIModel {
  providerId: string;  // ObjectId reference to Provider
  // ... 其他字段不变
}
```

### Agent Schema 变更

```typescript
// agent.schema.ts — model 嵌入文档
model: {
  id: string;           // modelId
  name: string;         // displayName
  providerId: string;   // ← 新增，替代 provider
  model: string;        // 实际 API 调用名
  maxTokens: number;
  temperature?: number;
  topP?: number;
  reasoning?: { enabled, effort, verbosity };
}
```

### ModelService 重写核心逻辑

```typescript
// 改造后的调用链
async chat(modelId: string, providerId: string, messages, options): Promise<ModelChatResult> {
  // 1. 查模型
  const model = await this.modelModel.findOne({ modelId, status: 'active' });
  
  // 2. 查渠道
  const provider = await this.providerModel.findById(providerId);
  if (!provider || provider.status !== 'active') throw new Error('渠道不可用');
  
  // 3. 校验渠道支持该模型
  if (!provider.supportedModels.includes(model.modelId)) throw new Error('渠道不支持该模型');
  
  // 4. 通过代理层调用
  const result = await this.proxyService.chat(model, provider, messages, options);
  
  // 5. 成本计算
  const cost = await this.calculateCost(model, result.usage);
  
  return { response: result.response, usage: result.usage, finishReason: result.finishReason, cost };
}

// Agent 自定义 Key 覆盖
private resolveApiKey(provider: Provider, agentCustomKey?: string): string {
  if (agentCustomKey) return agentCustomKey;
  return decrypt(provider.apiKeyCiphertext);
}
```

### 存量兼容策略

Agents 表中已有大量数据使用 `model.provider: 'openai'` 字符串格式。改造后：

- **写入**：新创建/编辑的 Agent 强制写 `providerId`（不含 `provider`）
- **读取**：执行时优先读 `providerId`，若不存在则走兼容逻辑（按 `provider` 字符串查渠道）
- **兼容窗口**：在下个迭代中统一迁移历史数据

### 影响范围

- **后端**：
  - `apps/agents/src/modules/models/model.service.ts`（重写）
  - `apps/agents/src/modules/models/model-management.service.ts`（适配 DB）
  - `apps/agents/src/schemas/agent.schema.ts`（provider → providerId）
  - `apps/agents/src/modules/agents/agent-executor.service.ts`（适配 providerId）
  - `apps/agents/src/modules/agents/agent-executor-runtime.service.ts`（适配 providerId）
  - `apps/agents/src/modules/agents/agent.service.ts`（适配 providerId）
  - `apps/agents/src/modules/runtime/runtime-run-diagnosis.service.ts`（适配 providerId）
  - `apps/agents/src/modules/tools/builtin/agent-model-tool-handler.service.ts`（适配 providerId）
  - `libs/contracts/src/model.types.ts`（类型变更）
- **前端**：
  - `frontend/src/types/index.ts`（AIModel 类型变更）
  - `frontend/src/services/modelService.ts`（接口适配）
- **数据库**：agents collection 中 model.provider 字段逐步废弃，新增 model.providerId
- **API**：Agent CRUD 接口的 model 字段结构变更

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0045_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 执行引擎（native-agent-executor.engine.ts / native-streaming-agent-executor.engine.ts）中的 `resolveCustomApiKey` 逻辑保持不变，只是 Key 来源从"覆盖系统环境变量"变为"覆盖渠道 Key"
- ModelPricingService 中的 `getPricing(providerName, modelName)` 签名需调整：providerName 改为从 Provider 实体获取
- 注意 `buildModelConfig` 等方法中 `provider` 字段引用的全局替换
