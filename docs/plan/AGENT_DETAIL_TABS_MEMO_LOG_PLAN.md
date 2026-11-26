# Agent Detail Tabs Memo Log Plan

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0027 |
| 所属 Feature | [AGENT_MEMO](../feature/AGENT_MEMO.md) |
| 需求管理 ID | — |
| 所属项目 | seagull |
| Agent Name | opencode |
| Agent Session | — |
| 状态 | done |
| 优先级 | — |
| 创建日期 | 2026-03-05 |

## Scope
- Add agent detail page tabs for memo and log views.
- Memo tab supports managing and viewing agent memos.
- Log tab shows all logs for the agent.

## Plan
1. Locate agent detail route and page layout to insert a tabbed interface for "备忘录" and "日志". (frontend/router)
2. Implement the tab UI and shared layout container for the new sections. (frontend/ui)
3. Wire memo tab to existing memo data sources or define new API/state handling if missing. (frontend/state, app/backend/api if needed)
4. Wire log tab to existing agent log APIs with list rendering and pagination/sort. (frontend/state, app/backend/api if needed)
5. Update tests and docs if behavior or API surface changes. (test/docs)

## Risks / Dependencies
- Need to confirm existing memo and log endpoints/data models; may require new API work.
