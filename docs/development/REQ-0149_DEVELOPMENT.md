# Development: REQ-0149_LLM_LOG_QUERY_ENRICHMENT

> 日期：2026-11-27
> Requirement：[REQ-0149](../requirement/REQ-0149_LLM_LOG_QUERY_ENRICHMENT.md)
> Plan：[LLM_LOGS_PAGE_UI_COMPLIANCE_PLAN](../plan/LLM_LOGS_PAGE_UI_COMPLIANCE_PLAN.md)
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0149_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 实现摘要

`GET /api/llm-logs` 查询结果增强：为每条日志批量回填可读 name（`employeeName`、`connectorName`、`botName` 兜底），并新增 `sort` 排序参数（时间/耗时/tokens/成本，升/降序），缺省仍为 `timestamp` 倒序（向后兼容）。

## 2. 关键代码改动

| 交付物 | 位置 |
|---|---|
| 注入 `Employee`/`Agent`/`ConnectorClient` model + 注册 schema | `apps/agents/src/modules/llm-logs/llm-log.module.ts` |
| `QueryLlmLogsParams` 增 `sort` | `apps/agents/src/modules/llm-logs/llm-log.service.ts` |
| `parseSort()` 白名单解析 `<field>:<order>` | `apps/agents/src/modules/llm-logs/llm-log.service.ts` |
| `enrichLogs()` 批量回填 name（`$in` 单次查询，无 N+1） | `apps/agents/src/modules/llm-logs/llm-log.service.ts` |
| 三个 name 解析 helper（employee/connector/agent） | `apps/agents/src/modules/llm-logs/llm-log.service.ts` |

## 3. 验证

- 后端 `npx nest build agents` 通过。
- `npx eslint`（两个改动文件）通过。
- 返回字段向后兼容：不传 `sort` 时行为与现状一致；`employeeName`/`connectorName` 缺失回退原始 id。

## 4. 提交

（见 session 记录）

## 5. 阻塞项 / 待办

- name 回填为展示增强，不影响筛选逻辑（筛选仍按 id 精确匹配）。
- `agentBotId` 与 agent `id` 同源；日志中失配的 bot 仅 `botName` 兜底，不阻断展示。
