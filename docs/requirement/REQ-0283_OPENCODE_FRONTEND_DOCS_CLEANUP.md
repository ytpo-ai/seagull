# Requirement: REQ-0283_OPENCODE_FRONTEND_DOCS_CLEANUP

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0283 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md) |
| 所属 Plan | [OPENCODE_ACTIVE_TRIGGER_REMOVAL_PLAN](../plan/OPENCODE_ACTIVE_TRIGGER_REMOVAL_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-1b5fa324-eda7-4578-8a24-887bd30f9e97 |
| 状态 | in-review |
| 创建日期 | 2026-12-31 |
| 最后更新 | 2026-12-31 |

## 2. 需求描述

### 2.1 背景

opencode 主动触发专线退役后，前端 opencode 专用任务页与一批文档仍描述该已删能力，需一并清理，避免死引用与误导。

### 2.2 目标

删除前端 opencode 专用页面与相关类型；更新 feature / api / TODO 文档，标记清理完成。

### 2.3 验收条件

- [x] `pages/AgentTaskRunner.tsx` 及其路由/菜单入口已删除。
- [x] `agentService.ts` 中 `executionChannel?: 'native'|'opencode'` 类型及相关字段已清理。
- [x] `docs/feature/AGENT_RUNTIME.md` 中 opencode 章节已删除或标注「已移除（PLAN-0315）」。
- [x] `docs/feature/AGENT_BOT.md` 的 opencode 下线引用已更新。
- [x] `docs/api/AGENTS_API.md` opencode 端点说明已移除；`docs/api/LEGACY_API.md` `/ei/opencode/*` 标注退役。
- [x] `docs/TODO.md` TODO-003 / TODO-009 状态 → 已完成。
- [x] 前端 `npm run build` 通过（`app/frontend/package.json` 无 `lint` 脚本，以 `tsc` 严格类型检查 + build 替代）。

## 3. 技术方案摘要

- 前端：删除 opencode 专用任务页，移除 `executionChannel` opencode 枚举与相关字段。
- 文档：按 plan §5.3 逐项更新，确保无「opencode 主动触发」死引用。

### 影响范围

- **后端**：无。
- **前端**：`pages/AgentTaskRunner.tsx`（删）、`services/agentService.ts`（改）、路由/菜单入口（改）。
- **数据库**：无。
- **API**：无代码变更，仅文档更新。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0283_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- `docs/product/ENUMS_AND_STATES.md` 已是「遗弃 opencode」的决策表达，本次不改。
- 与 REQ-0282 后端清理配套，建议同批验收。
