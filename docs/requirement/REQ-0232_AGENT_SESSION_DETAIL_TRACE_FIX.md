# Requirement: REQ-0232_AGENT_SESSION_DETAIL_TRACE_FIX

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0232 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md) |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | B0005（lead） |
| Agent Session | session-5216f945-a6b7-47d8-8aee-f6a6ffea167c |
| 关联 Commit | `f15c5d2e docs(plan): REQ-0232 Session 详情轨迹数据修复（relay step号/回复/计时）`；`1032c839 fix(backend): relay 会话轨迹 step 号递增/回复不回退/计时补全（REQ-0232）`；`b13ef3bd fix(frontend): derive.ts 防御（回复过滤/stepIndex 重排/轨迹瞬时标记，REQ-0232）` |
| 状态 | draft |
| 创建日期 | 2026-12-13 |
| 最后更新 | 2026-12-14 |

## 2. 需求描述

### 2.1 背景

对比 DSH 会话与 `rock-relay-*` 会话，Session 详情的「对话 / 轨迹」有 4 处轨迹数据错误，根因在 relay 直通重建路径（`llm-proxy.service.ts`）的数据落库缺陷，前端 `derive.ts` 缺少防御。

### 2.2 目标

修复 relay 会话的轨迹数据（step 号 / 回复 / 计时），并让前端派生层对异常数据健壮。

### 2.3 验收条件

- [ ] 步数正确：relay 会话每轮步数 = 该轮 assistant 调用次数；统计 Tab「步数」、步骤 tag 正确。
- [ ] 排序正确：一步 = 一次思考 + 其工具调用，交错顺序不丢失。
- [ ] 回复正确：执行中（无正文）不显示「LLM 回复」；回复只在有正文时显示，思考/工具过程走折叠行。
- [ ] 轨迹概览图：输入 / 思考 / 工具都展示（输入可为标记点；有计时才画时长块，无计时进台账不画块）。

## 3. 技术方案摘要

后端 relay 路径修复（根因）+ 前端 `derive.ts` 防御。文件级改动：

### 后端 `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts`（relay 路径）

1. `recordRelayAssistant`：`stepIndex` 不再恒 0 —— 用 session `metadata.relayStep`（per-turn 计数器，仿 `relayTurn`）在每个 assistant 消息落库时自增；`tool_call` part 与 message 同 step。
2. `buildRelayAssistantContent`：无正文时返回 `''`（工具调用已在 `tool_call` parts；`content` 不再回退 `[工具调用]\n...`）。
3. （计时）reasoning / tool_call / tool_result part 补 `startedAt/endedAt`：在 `PassthroughTurnContext` 记录请求开始时间，回包时写 `endedAt`；tool_result 用其往返时间。无上游事件时间时用接收顺序单调时间戳，使 `durationMs` 可算。

### 前端 `app/frontend/src/components/agent-detail/session/derive.ts`（防御）

1. `buildStep.reply`：`fromMessages` 过滤掉以 `[思考]` / `[工具调用]` 开头的回退正文；无正文时 `reply=''`（UI 显示「…」/「（无回复）」）。
2. `buildTurn` 兜底：若该轮所有非 user 消息 `stepIndex` 均为 0，按 `sequence`/时间顺序给 assistant 消息重排递增 stepIndex（parts 随 messageId 挂靠，自动跟随）。
3. `deriveTrajectory`：`user` 记录标记「瞬时」（duration null 也进台账 + 概览图显示 1px 标记）；reasoning/tool 仅 `durationMs>0` 画时长块，否则进台账不画块。

### 影响范围

- **后端**：`llm-proxy.service.ts`（relay 轨迹重建）
- **前端**：`derive.ts`
- **数据库**：无 schema 变更（仅 relay 路径写入字段修正）
- **API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0232_DEVELOPMENT.md) | 后端已完成（PLAN-0296/fix，commit `1032c839`）/ 前端 derive.ts 防御已完成（PLAN-0297，commit `b13ef3bd`） |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- ③（概览图缺思考/输入）依赖 relay 记录真实事件时间戳，属 PLAN-0296 遗留的计时缺口；若上游无事件时间，至少用接收顺序时间戳兜底，先保证「有块可画」。
- 本次修复不改 `agent_messages`/`agent_parts` schema，只改 relay 路径写入逻辑与前端派生。
- 后端（`llm-proxy.service.ts`）已在 `PLAN-0296/fix/relay-trace-alignment` 分支落地（commit `1032c839`）。
- 前端 `derive.ts` 防御（3 处）已在 `PLAN-0297/feat/agent-session-detail-redesign` 分支落地（commit `b13ef3bd`）：`buildStep.reply` 过滤回退正文、`buildTurn` stepIndex 全 0 重排、`deriveTrajectory` user 瞬时标记 + 时长块门控。
