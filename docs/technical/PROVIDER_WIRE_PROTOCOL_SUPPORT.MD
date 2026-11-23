# 官方渠道 Wire 协议支持矩阵（Provider Wire Protocol Support）

> 范围：梳理「内置官方渠道（Provider 预设）」各自原生支持的 wire 协议及其 baseUrl，作为「渠道多协议 endpoints」默认值的唯一事实源。
> 日期：2026-11-24
> 关联：`LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD`（§1.2 数据模型）· `LLM_WIRE_PROTOCOL_COMPARISON.MD`（协议差异）· REQ-0124（渠道多协议 endpoints）· REQ-0129（协议下放前端展示/选择）

---

## 0. 一句话结论

多数厂商已「同时兼容 OpenAI + Anthropic」两类协议，且**不同协议的 baseUrl 往往不同**（Anthropic 兼容端点通常带 `/anthropic` / `/apps/anthropic` / `/api/compatible` 等独立后缀）。因此渠道的 `endpoints` 必须按「协议 → 各自 baseUrl」建模，**不能用单一 baseUrl 推导所有协议**。

---

## 1. WireProtocol 枚举回顾

```ts
type WireProtocol = 'anthropic-messages' | 'openai-responses' | 'chat-completions'
```

| 协议 | 入站路径后缀 | 说明 |
|---|---|---|
| `anthropic-messages` | `/messages` | Anthropic Messages API（默认） |
| `openai-responses` | `/responses` | OpenAI Responses API（Codex 0.153.4+ 唯一 wire_api） |
| `chat-completions` | `/chat/completions` | OpenAI Chat Completions（兜底） |

> Gemini 原生协议（`generateContent`）**不是**上述任一 wire 协议，只作「出站翻译」目标，不产生 wire 端点。

---

## 2. 官方渠道协议支持矩阵

> 「✅」= 官方文档明确支持；「⚠️」= 第三方实测/社区证据，标注待确认；「—」= 不支持或已废弃。

| 预设 key | 厂商 | `chat-completions` | `openai-responses` | `anthropic-messages` | baseUrl 说明 |
|---|---|---|---|---|---|
| `openai` | OpenAI | ✅ `https://api.openai.com/v1` | ✅ `https://api.openai.com/v1` | — | 两协议同 baseUrl |
| `anthropic` | Anthropic | — | — | ✅ `https://api.anthropic.com` | 仅 Messages |
| `gemini` | Google Gemini | — | — | — | native `generateContent`，仅出站翻译 |
| `deepseek` | DeepSeek | ✅ `https://api.deepseek.com` | ✅ `https://api.deepseek.com` | ✅ `https://api.deepseek.com/anthropic` | Anthropic 用独立后缀 |
| `mistral` | Mistral AI | ✅ `https://api.mistral.ai/v1` | ✅ `https://api.mistral.ai/v1` | — | 无 Anthropic 兼容端点 |
| `alibaba` | 阿里云百炼 Qwen | ✅ `https://dashscope.aliyuncs.com/compatible-mode/v1` | — | ✅ `https://dashscope.aliyuncs.com/apps/anthropic` | Anthropic 用 `/apps/anthropic` |
| `alibaba-token-plan` | 百炼 Token Plan | ✅ `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | — | ✅ `https://dashscope-intl.aliyuncs.com/apps/anthropic` | 同 alibaba 模式 |
| `moonshot` | Moonshot Kimi | ✅ `https://api.moonshot.cn/v1` | — | ✅ `https://api.moonshot.cn/anthropic` | Anthropic 用 `/anthropic` |
| `xai` | xAI Grok | ✅ `https://api.x.ai/v1` | ⚠️ | —（Anthropic 已废弃） | Anthropic 兼容端点已 deprecated |
| `minimax` | MiniMax | ✅ `https://api.minimax.cn/v1` | — | ✅ `https://api.minimax.cn/anthropic` | Anthropic 用 `/anthropic` |
| `zhipu` | 智谱 GLM | ✅ `https://open.bigmodel.cn/api/paas/v4` | — | ✅ `https://open.bigmodel.cn/api/anthropic` | Anthropic 用 `/api/anthropic` |
| `doubao` | 火山方舟 Ark | ✅ `https://ark.cn-beijing.volces.com/api/v3` | ✅ `https://ark.cn-beijing.volces.com/api/v3` | ✅ `https://ark.cn-beijing.volces.com/api/compatible` | Anthropic 用 `/api/compatible` |

---

## 3. 数据模型结论

1. **`endpoints` 按「协议 → 各自 baseUrl」建模**（已符合 `ProviderEndpoints = Partial<Record<WireProtocol, { baseUrl }>>`）。
2. **预设需要显式声明 `endpoints`**（每协议各自 baseUrl），不能用单一 `baseUrl` + 协议列表推导——因为 DeepSeek/Kimi/GLM/MiniMax/Qwen/Doubao 的 Anthropic 端点都在独立路径上。
3. **存量迁移**：`type` + `baseUrl` → `endpoints[PROVIDER_TYPE_TO_WIRE_PROTOCOL[type]] = { baseUrl }`（现有 `resolveProviderEndpoints` / `endpointsFromProviderTypes` 已覆盖单协议回退）。

---

## 4. 与官方预设（`official-presets.ts`）的映射

每个预设应补齐 `endpoints`（当前仅有 `formats` + 单一 `baseUrl`）：

- 新增预设字段 `endpoints?: ProviderEndpoints`（协议 → baseUrl）。
- `createFromPreset` 优先用 `preset.endpoints`，缺失时回退 `endpointsFromProviderTypes(preset.formats, baseUrl)`。
- `type` 仍取 `formats[0]`（adapter 标记），不随 endpoints 数量变化。

---

## 5. 待确认项（低置信度）

| 项 | 说明 | 影响 |
|---|---|---|
| `xai` Responses | xAI 官方「引导用户用 Responses 或 gRPC」，但未找到明确 `/responses` 端点文档 | 本轮保守不默认启用，仅 `chat-completions` |
| `minimax` baseUrl 域名 | 现有预设用 `api.minimax.chat`，官方文档为 `api.minimax.cn` | 仅 Anthropic 端点用 `api.minimax.cn/anthropic`；是否迁移 OpenAI baseUrl 另议 |
| `alibaba-token-plan` 平台迁移 | 用户指出新平台 `platform.qianwenai.com`（`token-plan.maas.qianwenaiapi.com/...`）已承接 Token Plan | 属于数据准确性跟进项，本次不改 baseUrl，仅补 Anthropic 端点 |
| `gemini` OpenAI 兼容端点 | Google 有 `/v1beta/openai/` 兼容层，但非预设默认 | 暂不作为 wire 端点 |

---

## 6. 各官方渠道模型类别（当前阵容）

> 2026-11-24 审计：DeepSeek / Mistral / Qwen / Kimi / MiniMax / GLM / Doubao 的模型列表已从旧代际刷新为当前阵容（同步 `official-presets.ts` 与旧模型库 `src/config/models.ts`）。

| 预设 key | 模型类别 / 阵容 |
|---|---|
| `openai` | GPT-5.x 旗舰（Pro / 标准 / Mini / Nano）、Codex 代码系列、GPT-4.x、o 系列推理（o3 / o4） |
| `anthropic` | Claude Opus / Sonnet / Haiku（4.6 / 4.5 / 4.1 代际） |
| `gemini` | Gemini 3.1 / 3 Pro / 3 Flash / 2.5 / 2.0 / 1.5（Pro / Flash） |
| `deepseek` | DeepSeek Flash（V4.1）+ DeepSeek V4 Pro |
| `mistral` | Mistral Large / Medium / Small（`-latest` 别名）+ Codestral |
| `alibaba` | Qwen4 Max（旗舰）/ Qwen3.8 Max / Qwen3.6 Plus / 3.5 Plus / Coder 系列 / Plus / Flash |
| `alibaba-token-plan` | Qwen3 Max / Qwen3 Coder Plus（Token Plan 套餐） |
| `moonshot` | Kimi K3.1 Pro（旗舰）/ K3 / K2.7 Code / K2.6 |
| `xai` | Grok 4 / Grok 3 |
| `minimax` | MiniMax M3（旗舰） |
| `zhipu` | GLM-5.3（旗舰）/ GLM-5.3 Flash / GLM-5.3 FlashX |
| `doubao` | Doubao Seed 2.1 Pro / 2.1 Turbo / 2.0 Mini（版本化 ID） |

> 备注：
> - DeepSeek 旧名 `deepseek-chat` / `deepseek-reasoner` 为 pre-V4 别名，已替换为 `deepseek-flash` / `deepseek-v4-pro`。
> - Qwen4-Max 于 2026-11-16 正式发布（Qwen4 系列另有 Flash / Plus / 27B 为预览版）；`qwen-max` 别名随平台自动升级到最新旗舰。
> - Doubao 火山方舟标准 API（`api/v3`）模型 ID 为版本化格式（`doubao-seed-2-1-pro-260628` 等，取自 models.dev 价格缓存）；可改用 `doubao-seed-evolving` 别名自动跟随最新快照，避免版本号过期。
> - `alibaba-token-plan` 模型列表按套餐映射，本次仅保留既有映射，未随主站新增旗舰（套餐内模型以平台为准）。

---

## 7. 模型价格机制（models.dev 同步）

Seagull 已内置模型价格同步机制（`apps/agents/src/modules/models/model-pricing.service.ts`）：

- **数据源**：`https://models.dev/api.json`，启动时拉取并缓存到 `data/cache/models-pricing.json`（当前 8572 个模型、226 家 provider，更新时间 2026-11-10）。
- **用途**：目前仅用于**成本核算**（`calculateCost`），**未**用于生成/校验官方预设的模型清单。
- **刷新**：`POST /api/usage/pricing/refresh` 手动刷新；另有 60 分钟定时刷新。

结论：该价格数据**可作为模型清单的较新来源**（覆盖 Kimi K3.1 Pro / GLM-5.3 / MiniMax M3.1 / Mistral Large 4 / Grok 4.7 / DeepSeek V4 等），但有三点局限：

1. 只含「模型名 + 价格」，**不含上下文长度 / 能力标签**，无法完全替代预设里的元数据。
2. provider 命名与预设不一致（models.dev 用 `alibaba` / `volcengine` / `moonshotai` / `zhipuai` / `xai`，且有 `-cn` / `coding-plan` / `token-plan` 变体），需映射。
3. 缓存相对厂商发布有滞后（如 `qwen4-max` 11-16 发布，11-10 的缓存尚无）。

后续可将预设模型清单改为「从价格缓存同步模型名/价格 + 人工维护上下文/能力」的混合方案，避免反复人工刷新。

---

## 8. 参考资料

- OpenAI Responses API 迁移：[developers.openai.com](https://developers.openai.com/api/docs/guides/migrate-to-responses)
- DeepSeek 模型与价格（含 Anthropic BASE URL + Responses/Anthropic 支持）：[api-docs.deepseek.com/zh-cn/quick_start/pricing](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) · [Messages API](https://api-docs.deepseek.com/zh-cn/api/create-message/)
- 千问AI平台 Token Plan（OpenAI/Anthropic 双协议 baseUrl）：[platform.qianwenai.com](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-personal-quickstart.md) · [其他工具](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/other-tools)
- 阿里云百炼 Base URL 总览（OpenAI/Anthropic 兼容）：[alibabacloud.com](https://www.alibabacloud.com/help/zh/model-studio/base-url)
- Kimi Messages API（Anthropic 兼容）：[platform.kimi.com](https://platform.kimi.com/docs/api/messages)
- 智谱 Claude API 兼容：[docs.bigmodel.cn](https://docs.bigmodel.cn/cn/guide/develop/claude/introduction)
- MiniMax 前置准备（OpenAI/Anthropic baseUrl）：[platform.minimax.cn](https://platform.minimax.cn/docs/guides/quickstart-preparation)
- 火山方舟 Anthropic/OpenAI 兼容 baseUrl：[docs.volcengine.com](https://docs.volcengine.com/docs/ark/coding-plan-personal-ai-other-tools) · [ZCode 接入](https://docs.volcengine.com/docs/ark/ai-tools-zcode)
- Mistral 协议实测（Chat Completions + 原生 Responses，无 Anthropic）：[sub2api PR #8936](https://github.com/Wei-Shaw/sub2api/pull/8936)
- xAI 能力矩阵（Anthropic 兼容已废弃）：[ghc-proxy research](https://github.com/wxxb789/ghc-proxy/blob/main/docs/research/xai-api-capability-matrix-2026-08-14.md)
