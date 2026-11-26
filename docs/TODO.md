# 项目待办清单（TODO）

> 集中记录待办事项，防止遗忘。完成一项后请勾选并补充完成日期，或在对应 item 中更新状态。
>
> 约定：
> - `[ ]` 未开始；`[~]` 进行中；`[x]` 已完成
> - 每条 TODO 标注「背景 / 影响范围 / 前置条件 / 建议步骤」，便于后续直接执行

---

## 待办事项

### TODO-1 删除废弃的旧 LLM 连接代码（V1/V2 Provider）

- [~] **删除废弃的旧 LLM 连接代码（V1/V2 Provider 及 AIV2Provider）** — 由 [PLAN-0269](../docs/plan/LEGACY_LLM_PROVIDER_CLEANUP_PLAN.md) 落地执行中

#### 背景

系统已完成「模型渠道化」改造：新增了渠道（Provider）功能，统一通过
`ProxyService + Adapter` 架构（`apps/agents/src/modules/proxy/`）调用上游 LLM。
但**原有 LLM 连接代码仍完整保留**，全部标注 `@deprecated`，仅作为「无 `providerId`
时的存量兼容回退路径」使用，尚未删除。

#### 待删除的旧代码

| 文件 | 说明 |
|---|---|
| `app/backend/libs/models/src/v1/base-provider.ts` | `BaseAIProvider` 抽象基类（`@deprecated`） |
| `app/backend/libs/models/src/v1/openai-provider.ts` | `OpenAIProvider`（`@deprecated`，请用 `OpenAICompatibleAdapter`） |
| `app/backend/libs/models/src/v1/anthropic-provider.ts` | `AnthropicProvider`（`@deprecated`，请用 `AnthropicAdapter`） |
| `app/backend/libs/models/src/v1/google-provider.ts` | `GoogleAIProvider`（`@deprecated`，请用 `GeminiAdapter`） |
| `app/backend/libs/models/src/aiv2-provider.ts` | `AIV2Provider`（`@deprecated`） |
| `app/backend/libs/models/src/index.ts` | 移除上述旧 Provider 的 `export` |

#### 仍在引用旧代码的位置（删除前必须先迁移）

核心入口：`app/backend/apps/agents/src/modules/models/model.service.ts`

- `import { AIV2Provider, AnthropicProvider, BaseAIProvider, GoogleAIProvider, OpenAIProvider } from '@libs/models'`
- 旧注册表：`private providers = new Map<string, BaseAIProvider>()`
- 旧方法：`registerProvider` / `ensureProvider` / `ensureProviderWithKey` /
  `getProvider` / `chatViaLegacyProvider` / `shouldUseAIV2Provider` / `parseCsvEnv` /
  `createGenericProvider` / `getAvailableModels` / `initializeDefaultModels`
- 双路径路由：`chat()` / `streamingChat()` 中「无 `providerId` 时回退旧路径」的分支

旧方法的**当前实际调用方**（迁移这些调用方后旧代码才能下线）：

| 文件 | 调用 |
|---|---|
| `apps/agents/src/modules/models/model.controller.ts` | `getAvailableModels()`、`registerProvider(model)` |
| `apps/agents/src/modules/agents/agent.service.ts` | `ensureProvider(modelConfig)` |
| `apps/agents/src/modules/agents/agent-executor.service.ts` | `registerProvider(modelConfig, customApiKey)` |
| `apps/agents/src/modules/agents/executor-engines/native-agent-executor.engine.ts` | `ensureProviderWithKey(...)` |
| `apps/agents/src/modules/agents/executor-engines/native-streaming-agent-executor.engine.ts` | `ensureProviderWithKey(...)` |
| `apps/agents/src/modules/runtime/runtime-run-diagnosis.service.ts` | `ensureProviderWithKey(...)` |

#### 关联的兼容期残留（一并清理）

- 数据迁移脚本：`app/backend/scripts/migrate/agent-model-provider.ts`
  （`agent.model.provider` → `agent.model.providerId`，保留 `model.provider` 字段的兼容期逻辑）
- 环境变量：`.env` / `.env.example` 中的 `LLM_PROVIDER_V2_ENABLED`、
  `LLM_PROVIDER_V2_PROVIDERS`、`LLM_PROVIDER_V2_MODELS`
  （注意：当前 `.env` 中 `LLM_PROVIDER_V2_ENABLED=true` 且 provider 白名单为 `openai`，说明 OpenAI 请求当前仍在走 AIV2Provider 旧路径）

#### 前置条件（满足后再动手）

1. 确认所有 Agent 均已通过渠道（`providerId`）配置模型，存量数据已迁移完成
2. 所有上述调用方已切换到渠道驱动新接口（传 `providerId`）
3. 线上/测试环境不再命中 `LLM_PROVIDER_V2_ENABLED=true` 的旧路径

#### 建议步骤

1. 迁移 `model.service.ts` 的 6 处调用方 → 全部走 `chatViaChannel` / `streamChatViaChannel`
2. 删除 `model.service.ts` 中的旧注册表与旧方法，移除 `@libs/models` 旧 Provider 依赖
3. 删除 `libs/models/src/v1/*` 与 `aiv2-provider.ts`，清理 `index.ts` 导出
4. 清理 `scripts/migrate/agent-model-provider.ts` 及 `.env*` 中 `LLM_PROVIDER_V2_*` 变量
5. 跑通 lint / typecheck / 测试，确认无旧 Provider 引用残留

---

<!-- 后续新增待办按 TODO-N 顺序追加于此 -->
