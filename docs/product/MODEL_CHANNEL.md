# 模型接入渠道与模型库 产品设计（model_channel）

> 所属 1 级模块：`agent`
> 2 级功能：`agent/model_channel`（模型接入渠道 + 模型库）
> 状态：✅ 已确认（2026-11-25）
> 关联：`DECISIONS.md` · `ENUMS_AND_STATES.md` §13 · `docs/feature/AGENT_BOT.md` · 技术文档 `docs/technical/MODEL_DATA_SYNC_AND_FILTERING.MD`

## 1. 定位

模型接入渠道与模型库是 Agent 调用的「上游模型」体系：负责从 models.dev 同步全量模型目录，将其组织为「模型系列 × 提供商」的二维结构，并允许用户在 Seagull 内定义「内部渠道」接入上游模型，最终供 Agent 选择与调用。

## 2. 确定性事实（枚举 / 状态机 / 字段）

### 2.1 提供商三层分类（核心概念）

| 概念 | 定义 | 数据来源 | 例子 |
|---|---|---|---|
| **官方提供商** | 模型的第一方厂商，直接研发/发布模型 | `app/data/model-providers.json` 中 `type: "official"` | openai、google、anthropic、moonshotai(Kimi)、alibaba(Qwen)、deepseek、zhipuai(GLM)、volcengine(豆包)… |
| **第三方提供商** | 转售/聚合接入上游模型的厂商 | `app/data/model-providers.json` 中 `type: "third-party"`（未登记默认按第三方） | openrouter、adzuki、inco、novita-ai、siliconflow、together… |
| **内部渠道** | Seagull「渠道管理」里定义的渠道，本质是接入官方/第三方提供商的上游端点 | `providers` 集合（MongoDB） | 用户手动/预设创建的 Provider |

### 2.2 模型系列（family）

| 事实 | 权威取值 | 来源 | 状态 |
|---|---|---|---|
| family（模型系列） | 跨提供商识别"同一模型线"的品牌，如 `kimi / qwen / gpt / claude / gemini / deepseek / grok / glm / doubao / mistral / minimax`；未命中归 `other` | `app/data/model-families.json`（`matchers` 对 `model` 字段小写子串匹配） | ✅ |
| family 判定规则 | 按 `matchers` 顺序首个命中即归属；一个模型只属于一个 family；family 在 models.dev 同步时计算并写入模型库 | 2026-11-25 确认 | ✅ |
| officialProvider | 每个 family 关联其官方提供商 key（如 kimi → moonshotai） | `model-families.json` | ✅ |

### 2.3 枚举取值

| 事实 | 权威取值 | 来源 | 状态 |
|---|---|---|---|
| provider type（渠道协议） | `openai-compatible / anthropic / gemini` | 2026-11-25 确认 | ✅ |
| provider auth | `api-key` | 2026-11-25 确认 | ✅ |
| provider status（内部渠道状态） | `active / disabled` | 2026-11-25 确认 | ✅ |
| 提供商分类（upstream type） | `official / third-party` | 2026-11-25 确认 | ✅ |
| model status | `active / disabled` | 2026-11-25 确认 | ✅ |
| model deprecated | `boolean`（models.dev 目录废弃标记） | 2026-11-25 确认 | ✅ |
| model tier（模型档位） | `high / medium / low` | D-022 | ✅ |

### 2.4 「接入」语义

| 事实 | 权威取值 | 来源 | 状态 |
|---|---|---|---|
| 模型「已接入」 | 模型 id ∈ 任一「用户添加内部渠道」（含 API Key）的 `supportedModels` 并集 | 2026-11-25 确认 | ✅ |
| 模型管理页接入开关默认值 | `已接入`（默认只看已接入） | 2026-11-25 确认 | ✅ |

## 3. 状态机 / 流转

- 内部渠道（Provider）：`active ⇄ disabled`（启停），删除为物理删除（二次确认）。
- 模型：`active ⇄ disabled`；`deprecated` 由 models.dev 同步标记（目录废弃），非用户手动状态。
- family：无状态机（同步时静态计算）。

## 4. 边界与不做的事

- 本功能负责：模型目录同步、family/提供商分类、模型库筛选（接入开关 / 系列 / 内部渠道 / 官方+第三方渠道）、内部渠道对模型的绑定（supportedModels）。
- 本功能不负责：实际模型调用转发（属 proxy/relay）、用量计费（属 system/usage_billing）、飞书等消息渠道（属 channel/feishu，与「模型渠道」不同概念）。

## 5. 关联

- feature 文档：`docs/feature/AGENT_BOT.md`
- UI 描述：模型管理页 `docs/feature/AGENT_BOT.md`（暂未拆分 ui 文档）
- 技术文档：`docs/technical/MODEL_DATA_SYNC_AND_FILTERING.MD`
- 决策：`docs/plan/MODEL_CHANNEL_EXTERNAL_CHANNEL_FILTER_PLAN.md`（外部渠道展示与筛选，已实现 REQ-0132/0133）
- 上游数据源：models.dev（`data/cache/models-pricing.json` 运行时缓存）
