# Development: CONNECTOR_REQ-0141_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0141 外部工具服务状态上报 Seagull + 云端存储](../requirement/REQ-0141_TOOL_SERVICE_STATUS_REPORT.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_TOOL_SERVICE_STATUS_PLAN](../plan/ROCK_TOOL_SERVICE_STATUS_PLAN.md) |
| 开发日期 | 2026-11-25 |
| 状态 | 已完成 |

## 2. 实现摘要

REQ-0140 让 Rock 能周期探测外部工具服务在线状态，但状态只存在本地。本次补「上报 + 云端存储」链路：Rock 在工具服务状态变化时，把 `{ tools: [{ id, running, version?, lastCheckedAt }] }` POST 到 Seagull 新增的 `POST /v1/connectors/tool-status`，鉴权复用 connector key（bearer），云端按 clientId upsert 到新 collection `connector_client_tool_statuses`。

## 3. 代码改动点

### Rock（`workspace/rock`）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-tool-inventory/src/report.ts`（新增） | `postToolStatus(url, key, tools, fetchFn?)`：POST `{ tools }`，`Authorization: Bearer <connector key>`，非 2xx 抛错 |
| `packages/rock/rock-tool-inventory/src/index.ts` | `reportServiceStatus()`：状态变化时复用 `rockOnboarding.getRecord()` 的 baseUrl/key，POST 到 `${baseUrl}/v1/connectors/tool-status`，best-effort、无 key 静默跳过 |

### Seagull（`app/backend/apps/agents`）

| 文件 | 改动说明 |
|------|----------|
| `schemas/connector-client-tool-status.schema.ts`（新增） | `ConnectorClientToolStatus`（collection `connector_client_tool_statuses`，clientId unique upsert + `tools: ConnectorClientToolRow[]`）+ 内嵌 `ConnectorClientToolRow`（id/running/version?/lastCheckedAt?） |
| `modules/connectors/connector-client/connector-client.service.ts` | 新增 `ToolStatusRow` 类型 + `reportToolStatus(clientId, employeeId, tools)`（规范化后 `updateOne` upsert，`$setOnInsert.createdAt`） |
| `modules/connectors/gateway/connector-gateway.controller.ts` | 新增 `@Post('tool-status')`：bearer key → `resolveClientByKey` → `reportToolStatus`，无/无效 key 返回 `{ ok: false }`（对齐 heartbeat 语义） |
| `modules/connectors/connectors.module.ts` | 注册 `ConnectorClientToolStatus` schema |

### 文档（`docs/`）

| 文件 | 改动说明 |
|------|----------|
| `docs/plan/ROCK_TOOL_SERVICE_STATUS_PLAN.md` | 新增：周期探测 + 上报计划 |
| `docs/requirement/REQ-0140_ROCK_TOOL_SERVICE_PROBE.md` / `REQ-0141_TOOL_SERVICE_STATUS_REPORT.md` | 新增：需求拆解 + 验收条件 |
| `docs/requirement/_INDEX.md` | 登记 REQ-0140/REQ-0141 + 更新合计/下一个编号（141 / REQ-0142） |
| `docs/feature/CONNECTOR.md` | 追溯表新增 REQ-0140/REQ-0141 行 |

## 4. 验证结果

- [x] Seagull 单元测试通过：`connector-client.service.spec`（新增 `reportToolStatus` upsert 用例）+ 新增 `connector-gateway.controller.spec`（tool-status 鉴权/上报 4 例）
- [ ] 宿主机端到端联调（Rock 上报 → Seagull 落库）

## 5. 备注

- 鉴权与 `rock-heartbeat` 的 `POST /v1/connectors/heartbeat` 一致：bearer connector key；无 key 静默跳过。
- 上报触发：状态**变化**时上报（非 10s 固定全量 POST），失败静默、下次变化重报。
- 本需求不做 Seagull 管理端新 UI（Rock 管理页工具状态列留后续）。
- 既有无关失败：`connectors` 模块下 `llm-proxy-anthropic.spec.ts` 引用已不存在的导出（`anthropicToChatRequest`/`chatResultToAnthropic`），属历史遗留，未在本需求处理。
