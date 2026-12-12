# Requirement: REQ-0226_CLOUD_LLM_ADAPTER_SESSION_CONTENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0226 |
| 所属 Feature | [connector](../feature/CONNECTOR.md) |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296，follow-up） |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-12-13 |
| 最后更新 | 2026-12-13 |

## 2. 需求描述

### 2.1 背景

PLAN-0296 已用 connector-event 全量重建 gateway-reporter（DSH `session/event`）轨迹。但 `cloud-llm-adapter`（Rock 委派器自身 LLM 调用，路径①直连云端 llm-proxy）产生的会话内容——system/user/assistant/tool/step——是否也完整进入 Seagull 的 `agent_sessions + agent_messages + agent_parts` 尚未确认。llm-proxy 直通已降级为只回 usage/cost/llm_logs、不再落消息，因此路径①的会话内容必须依赖 gateway-reporter 上报的 DSH 事件来重建，需确认这条链路完整无缺口。

### 2.2 目标

让 `cloud-llm-adapter` 的会话内容（system/user/assistant/tool/step）被 Seagull 完全收集，与 gateway-reporter 轨迹形态一致、一一对应。

### 2.3 验收条件

- [ ] cloud-llm-adapter 路径产生的 user/assistant/tool/step 内容，在 Seagull 的 `agent_messages + agent_parts` 中完整可查（不含空 assistant、不丢工具调用/结果）。
- [ ] 确认/补齐：cloud-llm-adapter 的 DSH 事件被 gateway-reporter 正常上报并重建（session 归属正确、无整批拒收）。
- [ ] 单测：一条 cloud-llm-adapter 产生的 DSH 事件流回放后，messages/parts 与事件一一对应。

## 3. 技术方案摘要

排查「cloud-llm-adapter 会话内容 → DSH session/event → gateway-reporter → connector-event 重建」完整链路，找出缺失点并补齐（可能涉及 Rock 侧事件上报 / 云端重建路由 / llm-proxy 直通内容旁路）。具体实现由执行 agent 落地。

### 影响范围

- **后端**：connector-event 重建 / llm-proxy 直通内容回收（如需）。
- **Rock**：cloud-llm-adapter / gateway-reporter（如需）。
- **前端**：无。
- **数据库**：无（沿用 agent_messages/agent_parts）。

## 4. 关联文档

- [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296）
- [AGENT_CONNECTOR_PROTOCOL](../../docs/technical/AGENT_CONNECTOR_PROTOCOL.MD)
