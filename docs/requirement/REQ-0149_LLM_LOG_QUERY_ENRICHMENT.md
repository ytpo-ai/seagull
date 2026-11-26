# Requirement: REQ-0149_LLM_LOG_QUERY_ENRICHMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0149 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Seagull / LLM Proxy / 可观测） |
| 所属 Plan | [LLM_LOGS_PAGE_UI_COMPLIANCE_PLAN](../plan/LLM_LOGS_PAGE_UI_COMPLIANCE_PLAN.md) |
| 需求管理 ID | — |
| Agent Name | dsh |
| Agent Session | session-9573a4cd-f105-45bb-aa7f-eb804625e654 |
| 状态 | in-progress |
| 创建日期 | 2026-11-27 |
| 最后更新 | 2026-11-27 |

## 2. 需求描述

### 2.1 背景

`GET /api/llm-logs` 返回的每条日志只含 `employeeId` / `connectorClientId` 原始 id，前端无法在列表中展示可读的员工姓名与 Rock（connector）名称，违反 UI 规范「有 name 显示 name」与「归属字段不得缺失」。此外列表固定按 `timestamp` 倒序，无用户可切换的排序能力。

### 2.2 目标

1. 查询返回为每条日志补 `employeeName`（employeeId → 员工姓名）、`connectorName`（connectorClientId → connector `name`），缺失时回退原始 id。
2. 查询支持 `sort` 排序参数（时间/耗时/tokens/成本，升/降序），缺省仍为 `timestamp` 倒序（向后兼容）。

### 2.3 验收条件

- [ ] `GET /api/llm-logs` 每条日志新增 `employeeName?`、`connectorName?` 字段，值来自 Employee.name / ConnectorClient.name，缺失回退 id。
- [ ] 支持 `sort=<field>:<order>`（field ∈ `timestamp` / `durationMs` / `cost` / `tokens.total`，order ∈ `asc`/`desc`），非法值回退默认 `timestamp:desc`。
- [ ] 批量回填采用 `$in` 单次查询，无 N+1。
- [ ] 缺省（不传 sort）行为与现状一致（`timestamp` 倒序），不破坏现有调用。

## 3. 技术方案摘要

- `llm-log.service.ts`：注入 `Employee` / `Agent` / `ConnectorClient` model（复用 `ConnectorClientService` 的 `employeeNameByEmployeeId` / `agentNameById` 同款批量 `$in` 解析模式）；`query()` 末尾对 `logs` 批量回填 name；`sort` 白名单解析成 Mongo `.sort()` 规范（嵌套字段用 `'tokens.total'`）。
- `llm-log.module.ts`：`MongooseModule.forFeature` 追加 `Employee`（`src/shared/schemas/employee.schema`）、`Agent`、`ConnectorClient` schema。
- `QueryLlmLogsParams` 新增 `sort?: string`。

### 影响范围

- **后端（agents）**：`modules/llm-logs/llm-log.service.ts`、`llm-log.module.ts`。
- **API**：`GET /api/llm-logs` 返回结构与查询参数扩展（向后兼容）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0149_DEVELOPMENT.md) | 开发完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 复用 `ConnectorClientService` 已具备的「employeeId → 姓名」「agentId → 名称」批量解析模式，保持实现一致。
- name 回填为展示增强，不影响筛选逻辑（筛选仍按 id 精确匹配）。
