# Requirement: REQ-0044_PROXY_LAYER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-002 |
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

当前 Seagull 使用 V1（各厂 SDK）和 V2（Vercel AI SDK）双轨 Provider 架构直接调用上游 API。需要改为 GateWay 式的代理层，统一请求构建与协议适配。

### 2.2 目标

1. 实现 ProxyService：接收 Model + Provider 配置，构建并发送上游请求
2. 实现三种协议适配器：OpenAICompatibleAdapter / AnthropicAdapter / GeminiAdapter
3. 实现 SSE 流式转换器，支持非流式和流式两种模式
4. 支持远程图片 URL → base64 的内联预处理（防 SSRF）
5. 与现有 ModelService 整合

### 2.3 验收条件

- [ ] ProxyService.chat() 可接收 messages + model + provider 参数，返回标准化响应
- [ ] ProxyService.streamChat() 支持 SSE 流式输出
- [ ] OpenAICompatibleAdapter 正确处理 `/chat/completions` 请求构建与响应解析
- [ ] AnthropicAdapter 正确处理 `/v1/messages` 协议（含图片 URL 处理）
- [ ] GeminiAdapter 正确处理 `generateContent` 协议
- [ ] 流式模式下 `[DONE]` 标记和 usage 提取正确
- [ ] 远程图片 URL 可正确下载并转为 base64 data URL
- [ ] 非 2xx 响应 → 抛出明确错误（含状态码和响应体）

## 3. 技术方案摘要

### 适配器接口

```typescript
interface UpstreamAdapter {
  readonly type: ProviderType;
  buildRequest(input: BuildRequestInput): Promise<AdapterRequest>;
  parseResponse(text: string, modelId: string): Record<string, unknown>;
  createStreamTransformer(): StreamTransformer;
}

interface BuildRequestInput {
  baseUrl: string;
  apiKey: string;
  modelId: string;
  body: Record<string, unknown>;  // OpenAI 格式的请求体
  stream: boolean;
  authType: AuthType;
}

interface AdapterRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
}
```

### 三种适配器实现

| 适配器 | 上游路径 | 认证方式 | 特殊处理 |
|--------|---------|---------|---------|
| `OpenAICompatibleAdapter` | `{baseUrl}/chat/completions` | `Bearer {key}` | 直接透传 |
| `AnthropicAdapter` | `{baseUrl}/v1/messages` | `x-api-key: {key}` | 需 OpenAPI ↔ Anthropic 格式转换 + 图片 URL SSRF 防护 |
| `GeminiAdapter` | `{baseUrl}/models/{modelId}:generateContent` | `?key={key}` 或 OAuth | model ID 在 URL 中 |

### ProxyService 核心逻辑

```
ProxyService.chat(model, provider, messages, options):
  1. adapter = resolveAdapter(provider.type)
  2. apiKey = decrypt(provider.apiKeyCiphertext)
  3. 预处理：内联远程图片 URL（下载 → base64）
  4. request = adapter.buildRequest({ baseUrl, apiKey, modelId, body, stream })
  5. response = fetch(request.url, { method: 'POST', headers, body })
  6. if !response.ok → throw HttpException(response.status, errorBody)
  7. return adapter.parseResponse(await response.text(), modelId)
```

### 流式处理

- OpenAI-compatible：透传 SSE chunk，提取 `data: [DONE]` 和 usage
- Anthropic：翻译 Anthropic SSE → OpenAI SSE 格式
- Gemini：翻译 Gemini SSE → OpenAI SSE 格式

### 图片内联预处理

复用现有 `AIV2Provider.inlineRemoteImages()` 逻辑，移到代理层作为独立工具函数：
- 检测 `image_url` 中的远程 URL
- `undici fetch` 下载（带代理 dispatcher）
- 限制 20MB
- 转为 `data:{mimeType};base64,{data}`

### 影响范围

- **后端**：`apps/agents/src/modules/proxy/`（新建模块，含 proxy.service.ts + adapters/）
- **前端**：无
- **数据库**：无
- **API**：无（代理层是内部服务，不直接暴露 API）

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0044_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 不实现多通道 Fallback（不符合需求：用户手动选择渠道）
- 不实现电路熔断器（ProviderUsageService）
- 代理层暂不处理 `x-ratelimit-*` 响应头
- Anthropic ↔ OpenAI 协议转换参考 team-llm-gateway 的 `anthropic-protocol.ts` 实现
- 图片下载需使用 `undici` 并注入代理 dispatcher（与现有 `libs/infra` 的 `getProxyDispatcher()` 一致）
