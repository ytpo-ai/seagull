# Development: REQ-0151_LEGACY_PROVIDER_PATH_MIGRATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0151_DEVELOPMENT |
| 关联 Requirement | [REQ-0151](../requirement/REQ-0151_LEGACY_PROVIDER_PATH_MIGRATION.md) |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [LEGACY_LLM_PROVIDER_CLEANUP_PLAN](../plan/LEGACY_LLM_PROVIDER_CLEANUP_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-eb1c7070-286c-4b6e-b18e-0f9d72d59880 |
| 开发日期 | 2026-11-27 |
| 状态 | 已完成 |

## 2. 实现摘要

把剩余走旧 Provider 的调用路径全部迁到渠道驱动，使旧回退路径不可达：

- `ModelService.chat/streamingChat` 去掉无 `providerId` 的旧回退分支，缺失时抛明确错误。
- native 流式首轮 `streamingChat` 透传 `providerId`（来自 `input.modelConfig`），此前首轮永远走旧路径。
- `testAgentConnection` 砍掉自定义 Key 分支，统一走渠道 Key（`apiKeyId` 入参保留兼容但被忽略）。
- `chatViaChannel/streamChatViaChannel` 改为 `toStandardMessages()` 透传 `ContentPart[]`（`imageUrl` → `image_url`），多模态不再字符串化。
- 删除 `agent.service.ts`、两个 native engine、`runtime-run-diagnosis.service.ts` 的冗余 `ensureProvider/ensureProviderWithKey`。
- 连带移除整套自定义 Key 解析链：`createResolveCustomApiKeyHandler`、`resolveCustomApiKey`、`AgentExecutorEngineInput.resolveCustomApiKey`、`ApiKeyService` 注入。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/modules/models/model.service.ts` | 删除旧注册表/旧方法；`chat/streamingChat` 要求 `providerId`；新增 `toStandardMessages` 多模态透传 |
| `apps/agents/src/modules/agents/executor-engines/native-streaming-agent-executor.engine.ts` | 流式首轮透传 `providerId` + `modelConfig.id`，移除 `ensureProviderWithKey` |
| `apps/agents/src/modules/agents/executor-engines/native-agent-executor.engine.ts` | 移除 `ensureProviderWithKey` 与 `ModelService` 注入（no-op） |
| `apps/agents/src/modules/agents/executor-engines/agent-executor-engine.types.ts` | 移除 `resolveCustomApiKey` 字段 |
| `apps/agents/src/modules/agents/agent-executor.service.ts` | 重写 `testAgentConnection`（渠道 Key）；删除自定义 Key 解析链与 `ApiKeyService` |
| `apps/agents/src/modules/agents/agent.service.ts` | `createAgent` 移除 `ensureProvider` 与 `ModelService` 注入 |
| `apps/agents/src/modules/runtime/runtime-run-diagnosis.service.ts` | 移除 `apiKeyId` 解密与 `ensureProviderWithKey`，保留 `providerId` 透传 |

### 前端

无。

### 数据库 / Schema

无。

## 4. 验证结果

- [x] Lint / TypeCheck 通过（`tsc -p tsconfig.json --noEmit` exit 0；`eslint` 无告警）
- [ ] 单元测试通过（无新增/改动测试）
- [ ] 功能验证通过（需运行时回归：native 详细链路、native 流式首轮、模型测试、diagnosis）

## 5. 踩坑记录

- `buildFailureResult` 返回对象里 `keySource: 'system'` 被 TS 推断为 `string` 而非字面量，导致赋给 `keySource?: 'custom' | 'system'` 报 TS2322；用 `'system' as const` 修复。
- 自定义 Key 机制不仅用于测试，还经 `resolveCustomApiKey` 注入到任务执行链路；迁移流式后该注入在渠道路径下本就是 no-op，故一并删除，避免留半死代码。
- `ContentPart` 的图片字段是 `imageUrl`，而 Proxy/Adapter 期望 OpenAI 风格的 `image_url`，透传时需显式映射，否则 Adapter 取不到 URL。

## 6. 关联 Fix

无。
