# Requirement: REQ-0048_CLEANUP

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-006 |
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

渠道化改造完成后，旧的 V1/V2 Provider 代码和静态 `AVAILABLE_MODELS` 需要清理。存量 Agent 数据需要迁移。

### 2.2 目标

1. 标记 V1/V2 Provider 为 deprecated（保留代码便于回滚）
2. 移除对 `AVAILABLE_MODELS` 静态数组的依赖
3. 编写存量数据迁移脚本（Agent.model.provider → providerId）
4. 种子脚本：一键初始化系统预设渠道和模型
5. 全链路测试验证

### 2.3 验收条件

- [ ] `libs/models/src/v1/` 和 `aiv2-provider.ts` 标记为 deprecated（添加注释 + 编译警告）
- [ ] `backend/src/config/models.ts` 的 `AVAILABLE_MODELS` 导出标记 deprecated，代码不再引用
- [ ] 迁移脚本可正常运行：扫描 agents 表 → 按 `provider` 值匹配渠道 → 写入 `providerId`
- [ ] 创建渠道后 Agent 可成功执行聊天（端到端验证）
- [ ] 模型管理 API 从 DB 查询模型（不再读静态数组）
- [ ] lint + typecheck + test 全部通过

## 3. 技术方案摘要

### 废弃标记策略

```typescript
// libs/models/src/v1/openai-provider.ts
/**
 * @deprecated 自模型渠道化改造后，V1 Provider 不再使用。
 * 如确认新代理层稳定，可于下个迭代删除。
 */
export class OpenAIProvider extends BaseAIProvider { ... }
```

### 数据迁移脚本

```typescript
// scripts/migrate-agent-model-provider.ts
async function migrate() {
  const agents = await AgentModel.find({ 'model.provider': { $exists: true }, 'model.providerId': { $exists: false } });
  
  for (const agent of agents) {
    const oldProvider = agent.model.provider; // 'openai', 'anthropic', ...
    // 查找匹配的渠道（按 presetKey 匹配）
    const provider = await ProviderModel.findOne({ presetKey: oldProvider, status: 'active' });
    if (provider) {
      agent.model.providerId = provider._id.toString();
      // 不删除 provider 字段，保留兼容
      await agent.save();
    }
  }
}
```

### 种子脚本

种子脚本用于系统初始化，创建预设渠道和导入模型：
- 遍历 `OFFICIAL_PRESETS`
- 对每个预设：检查是否存在对应 Provider（按 presetKey），不存在则创建（status: disabled，不含 API Key）
- 导入每个预设的模型到 `agent_model_registry`（upsert 模式）
- 输出报告：新增/更新/跳过的数量

### 全链路测试

1. **创建渠道**：通过 API 创建 OpenAI 官方渠道（填入有效 Key）
2. **创建模型**：检查 gpt-4o 等模型是否已导入
3. **创建 Agent**：选择渠道 + 模型，创建 Agent
4. **执行聊天**：Agent 发送消息 → 验证正常返回
5. **Key 覆盖**：Agent 绑定自定义 API Key → 验证使用自定义 Key
6. **渠道禁用**：禁用渠道 → Agent 执行应报错"渠道不可用"

### 影响范围

- **后端**：
  - `libs/models/src/v1/*` + `aiv2-provider.ts`（标记 deprecated）
  - `backend/src/config/models.ts`（标记 deprecated）
  - `apps/agents/src/modules/models/model-management.service.ts`（移除 `AVAILABLE_MODELS` 引用）
  - `scripts/`（迁移脚本、种子脚本）
- **前端**：无
- **数据库**：存量 agents.model.provider → providerId 迁移
- **API**：无新增

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0048_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|------|------|
| — | — | — |

## 5. 备注

- 迁移脚本需支持"试运行"模式（dry-run），列出将要变更的记录而不实际修改
- 旧 `AVAILABLE_MODELS` 中的模型数据与预设模型定义可能有差异，种子导入时以预设定义为准
- V1 Provider 依赖的 SDK 包（openai, @google/generative-ai）可暂不卸载，待确认无依赖后删除
- 迁移脚本依赖 MongoDB 连接，需在 NestJS context 或独立脚本中运行
