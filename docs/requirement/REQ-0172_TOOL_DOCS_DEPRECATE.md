# Requirement: REQ-0172_TOOL_DOCS_DEPRECATE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0172 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md)（跨 CONNECTOR） |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-8a4fe426-e714-4bac-84de-665be0fe14f7 |
| 状态 | done |
| 创建日期 | 2026-11-28 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

工具/鉴权相关文档存在与新规划（project key / bot key 双凭证，废除 `ak_live/as_live`、HMAC 工具链、内部进程内直调）不一致的过时内容。

### 2.2 目标

检查所有工具相关文档，不符合新规划的**标记为弃用**（或就地更新），避免后续 session 复用错误口径。

### 2.3 验收条件

- [ ] 列出并标记明显过时文档（见 §3 清单）。
- [ ] `AUTH_CREDENTIAL_LAYERS.MD` 的「Agent Tool 凭证（`ak_live/as_live`）」段落更新/标记弃用。
- [ ] 过时文档顶部加「已弃用，以新规划为准」标注，并指向 PLAN-0276。

## 3. 技术方案摘要

首查清单（开发时逐条核对并处理）：

| 文档 | 过时点 |
|------|--------|
| `docs/technical/AGENT_TOOL_AUTH_JWT_CREDENTIAL_TECHNICAL_DESIGN.md` | 描述 `ak_live/as_live`→JWT（RS256 设计稿），整篇被 REQ-0170 取代 |
| `docs/guide/AUTH_CREDENTIAL_LAYERS.MD` §2.3「Agent Tool 凭证」 | `ak_live/as_live` 机制被删除 |
| `docs/technical/TOOL_MANAGEMENT_COMPARISON.MD` | 「26 个内置工具」「AgentRoleToolHandler/MemoToolHandler」「AUTH_FREE 4 个」已过时（现 20 工具、2 免授权、7 handler） |
| `docs/feature/AGENT_TOOL.md` | `requirement` / `orchestration` 工具集已下线 |
| `docs/development/AGENTS_MCP_PLAN.md` | 历史开发记录，反映旧工具集 |

### 影响范围

- **文档**：上述文档 + 其余工具相关文档的弃用标记/更新。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0172_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 弃用标记用「已弃用（deprecated），以 PLAN-0276 / REQ-0172 为准」的统一标注。
- `AUTH_CREDENTIAL_LAYERS.MD` 的三层模型（project/connector/bot）仍有效，仅需局部更新，不整篇弃用。
