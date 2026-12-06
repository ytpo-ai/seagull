# Development: REQ-0150_LLM_LOGS_PAGE_UI_COMPLIANCE

> 日期：2026-11-27
> Requirement：[REQ-0150](../requirement/REQ-0150_LLM_LOGS_PAGE_UI_COMPLIANCE.md)
> Plan：[LLM_LOGS_PAGE_UI_COMPLIANCE_PLAN](../plan/LLM_LOGS_PAGE_UI_COMPLIANCE_PLAN.md)
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0150_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 实现摘要

按 `docs/rules/UI.md` 重构 LLM 日志页：筛选控件改造（员工 `Select`、Bot `SearchableSelect`、Rock 按 connector name `Select`、文本输入防抖 + 搜索/重置）、列表列合并并对齐筛选字段、排序下拉、语义色 + 统一组件、四态齐全。同步在 `UI.md` 新增「所有支持筛选的字段必须在列表展示」规则。

## 2. 关键代码改动

| 交付物 | 位置 |
|---|---|
| `LlmLogQuery` 增 `sort`；`LlmLogItem` 增 `employeeName`/`connectorName` | `app/frontend/src/services/llmLogService.ts` |
| 页面重构（筛选/合并列/排序/四态/语义色） | `app/frontend/src/pages/LlmLogs.tsx` |
| UI.md 新增规则（§1 / §5.1.7 / §8 检查点） | `docs/rules/UI.md` |

## 3. 验证

- 前端 `npm run build`（`tsc` + `vite build`）通过。
- 列表 9 列覆盖全部筛选字段：时间 / Bot / 用户+Rock / 模型+协议 / 来源 / 会话 ID / 状态 / 耗时 / Tokens+成本+缓存。
- 无硬编码色值，状态徽标复用 `Badge`，控件复用 `Input`/`Select`/`Button`/`SearchableSelect`。

## 4. 提交

（见 session 记录）

## 5. 阻塞项 / 待办

- Bot 下拉数据源 `GET /agents`（`agentBotId` 与 agent `id` 同源）；日志中失配的 bot 回退显示原始 id 副文本。
- Rock 下拉全量拉取 `GET /connectors/clients/all`（分页循环，单页上限 100）。
