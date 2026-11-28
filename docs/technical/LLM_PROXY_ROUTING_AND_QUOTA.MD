# LLM Proxy 细节（ROUTING & QUOTA）技术设计

> 版本：v1（设计稿，未实施）
> 日期：2026-11-13
> 范围：LLM Proxy 的额度控制、模型路由档位表、记忆注入拦截
> 关联决策：`docs/product/DECISIONS.md` D-003 / D-009 / D-021 / D-022 / D-023
> 关联文档：`docs/technical/AGENT_CONNECTOR_PROTOCOL.MD` §5（端点与流水线骨架）

---

## 0. 定位

本文档细化 `AGENT_CONNECTOR_PROTOCOL.MD` §5.3「8 步流水线」中的第 4（额度校验）、第 5（记忆注入）、第 6（模型路由）三步。

```
... → 3 渠道解析 → 4 额度校验 → 5 记忆注入 → 6 模型路由 → 7 转发上游 → ...
                       ▲            ▲            ▲
                       │            │            └── 本文档 §3
                       │            └── 本文档 §4
                       └── 本文档 §2
```

---

## 1. 核心目标

「成本感知的模型路由」（`POSITIONING.md` §2.3）在 Proxy 上的落地：**额度控制管上限，模型路由管档位**。

- **额度**：控制 agent 的日常/月度成本花销（第一版软约束：告警）。
- **路由**：按「职级 + 场景」把任务映射到性价比合理的模型档位，而非一味用最好模型。

---

## 2. 额度控制（D-021）

### 2.1 配置

```jsonc
// agent.config.llm.quota
{
  "quota": {
    "dailyCostLimitUsd": 5,      // 日额度（成本 $）
    "monthlyCostLimitUsd": 100,  // 月额度（成本 $）
    "overQuotaAction": "warn"    // 第一版仅 warn；后续可选 block / downgrade
  }
}
```

### 2.2 规则

| 维度 | 规则 |
|---|---|
| 挂载 | per agent（Agent API Key 映射） |
| 周期 | 每日 + 每月双周期 |
| 单位 | 成本 $ 为主；token 作参考显示 |
| 统计口径 | 复用 usage 聚合（`agent_messages` 的 `cost`），每日/每月快照 |
| 超限行为 | **只告警不阻断**（写 `quota_exceeded` 事件 + 消息中心告警），请求正常放行 |
| 演进 | 后续可开「硬阻断（429）」「软降级（强制 lowest 档）」 |

> 说明：第一版「只告警」= 软约束，目标是先观察各 agent 的真实成本曲线，再决定硬约束阈值。

---

## 3. 模型路由档位表（D-022）

### 3.1 档位与规则

```
最终档位 = clamp( tier默认档 + scenario调整 , low, high )
```

| tier | 默认档 | scenario 调整 |
|---|---|---|
| `core_kernel` | `high` | `planning`/`decision` +0（封顶）；`chat` -1 |
| `manager` | `high` | `planning`/`decision` +0；`chat`/`trivial` -1 |
| `executor` | `medium` | `planning`/`decision`/`review` +1；`chat`/`trivial` -1 |
| `intern` | `low` | 固定 `low` |

scenario 调整值约定：`planning / decision / review / 考核` → `+1`；`chat / 一次性 / trivial` → `-1`；其余 → `0`。

### 3.2 档位表配置

```jsonc
// agent.config.llm.routing
{
  "routing": {
    "enabled": true,
    "allowOverride": true,        // D-022：允许外部工具覆盖，但仍受额度约束
    "tiers": {
      "high":   { "providerId": "deepseek", "modelId": "deepseek-v4" },
      "medium": { "providerId": "deepseek", "modelId": "deepseek-v3" },
      "low":    { "providerId": "deepseek", "modelId": "deepseek-chat" }
    }
  }
}
```

- 每个 agent 在其**渠道支持模型**中指定每档模型；未配置则按 `model_registry` 的 `cost / capabilities` **自动分档**（按成本排序：top 1/3 → high，middle → medium，bottom → low）。

### 3.3 路由流程（Proxy 第 6 步）

```
请求带显式 model？
  ├─ 是 → allowOverride=true？ → 用请求 model（仍走额度校验）
  │                              └─ false → 忽略，强制按档位路由
  └─ 否 → 解析 tier + scenario → 计算档位 → 取该档模型 → 转发
```

### 3.4 演进

- 第一版：`tier + scenario` 静态映射（D-022）。
- 后续：LLM 动态判定复杂度（实时判断当前 step 复杂度再选档），先不做。

---

## 4. 记忆注入拦截（D-023）

### 4.1 注入位置

转发前，把「身份内核 + 记忆命中块」作为**固定前缀**拼到 **system message 最前面**。

```
原始 messages:
  [ { role: 'system', content: '<原 system prompt>' },
    { role: 'user', content: '...' } ]

注入后:
  [ { role: 'system', content: '<记忆固定前缀块>\n\n<原 system prompt>' },
    { role: 'user', content: '...' } ]
```

### 4.2 固定前缀块格式（cache-friendly）

```
[记忆·身份内核 vN]（稳定，勿轻易改写）
- 我是 <name>，<roleCode>，负责 <域>。决策偏好：<…>。边界：<…>。

[记忆·当前承诺]（如有）
- 承诺给 <人>：<内容>（截止 <日期>）

[记忆·相关经验]（检索命中，score 降序）
1. (fact, 0.82, 来源 run:abc) <内容>
2. ...
```

- **静态优先**：身份内核版本号稳定，格式固定，保证 prefix cache 命中。
- **内容来源**：`MEMORY.md` 的角色→记忆策略映射 + 身份内核分级（D-014）+ scope 过滤（D-015）。

### 4.3 双通道（D-003）

| 通道 | 说明 |
|---|---|
| **自动注入** | Proxy 第 5 步自动完成（外部工具无感知） |
| **主动拉取兜底** | `GET /connectors/sessions/:id/context`（供不走 proxy 的工具） |

---

## 5. 与 Proxy 流水线的映射

| 步骤 | 实现 | 本文档 |
|---|---|---|
| 4 额度校验 | 查 agent 日/月 cost 快照 → 超限写告警 | §2 |
| 5 记忆注入 | 组装固定前缀 → 拼 system message | §4 |
| 6 模型路由 | tier+scenario → 档位 → 取模型 → 转发 | §3 |

---

## 6. 缺口清单

| 能力 | 现状 | 缺口 |
|---|---|---|
| 额度统计 | usage 聚合已有（`docs/technical/USAGE_BILLING_ARCHITECTURE.MD`） | agent 级日/月额度配置 + 超限告警 |
| 档位表 | 无 | agent 档位配置 + 路由解析 + 自动分档 |
| 覆盖规则 | 无 | `allowOverride` 处理 |
| 记忆注入 | 记忆编排层设计（`MEMORY.md`，未实施） | Proxy 第 5 步注入实现 |
