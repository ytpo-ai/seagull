# Development: REQ-0172_TOOL_DOCS_DEPRECATE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0172_DEVELOPMENT |
| 关联 Requirement | [REQ-0172_TOOL_DOCS_DEPRECATE](../requirement/REQ-0172_TOOL_DOCS_DEPRECATE.md) |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-2008314b-53d9-42fc-ab61-d6ebb0bf4554 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

更新工具/鉴权相关文档到新规划（bot key AES + 工具执行统一鉴权 + 删除 `ak_live/as_live`）：`AUTH_CREDENTIAL_LAYERS.MD` 更新 bot key 存储口径、§2.3/§3/§4.3 更新并标记旧 Agent Tool 凭证弃用；`TOOL_MANAGEMENT_COMPARISON.MD` 顶部加「工具现状快照已过时」标注；`AGENT_TOOL.md` 条目 19 更新为统一鉴权口径；`AGENT_TOOL_AUTH_JWT_CREDENTIAL_TECHNICAL_DESIGN.md` 已带弃用横幅（前次 session 落盘）。

## 3. 代码改动点

### 文档

| 文件 | 改动说明 |
|------|----------|
| `docs/guide/AUTH_CREDENTIAL_LAYERS.MD` | bot key AES 口径 + 旧 JWT 凭证弃用标注 |
| `docs/guide/TOOL_MANAGEMENT_COMPARISON.MD` | 顶部加过时快照标注（20 工具/2 免授权/7 handler） |
| `docs/feature/AGENT_TOOL.md` | 条目 19 改为统一鉴权口径 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 无 |

## 4. 验证结果

- [x] 文档已核对并标记（无代码改动）
- 验证说明：明显过时文档均已就地更新或标注弃用，指向 PLAN-0276。

## 5. 踩坑记录

- `TOOL_MANAGEMENT_COMPARISON.MD` 为跨框架对比分析（非纯现状快照），采用顶部标注而非整篇弃用。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
