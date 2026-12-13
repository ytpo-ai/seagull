# Development: REQ-0232_AGENT_SESSION_DETAIL_TRACE_FIX

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0232 |
| 关联 Requirement | [REQ-0232_AGENT_SESSION_DETAIL_TRACE_FIX](../requirement/REQ-0232_AGENT_SESSION_DETAIL_TRACE_FIX.md) |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md) |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296） |
| 所属项目 | Seagull |
| Agent Name | B0005（lead） |
| Agent Session | session-540ca4fd-098d-48c1-ac52-b28434a7a726 |
| 开发日期 | 2026-12-14 |
| 状态 | 后端已完成 / 前端待 PLAN-0297 跟进 |
| 关联 Commit | `1032c839` fix(backend): relay 会话轨迹 step 号递增/回复不回退/计时补全（REQ-0232） |

## 2. 实现摘要

REQ-0232 修复 relay 直通重建路径（`llm-proxy.service.ts`）的 4 处轨迹数据错误，其中 3 处为后端根因，1 处为前端派生层防御（在 PLAN-0297 分支的 `derive.ts`，未合并，本轮不落地，见 §5）。

后端（本轮完成）：

1. **step 号递增**：`recordRelayAssistant` 不再写死 `stepIndex: 0`，改为经 `nextRelayStep` 在 `agent_sessions.metadata.relayStep` 上原子 `$inc` 自增（1-based）；换轮时 `rebuildRelayTurn` 在同一次 `findOneAndUpdate` 里 `$set metadata.relayStep=0` 重置，实现「每轮步数 = 该轮 assistant 调用次数」。
2. **回复不回退**：`buildRelayAssistantContent` 只返回正文 `text.trim()`，无正文时落 `''`（工具调用已在 `tool_call` parts，不再回退 `[工具调用]\n...` 占位）。
3. **计时补全**：`recordPassthroughResult` 把请求 `startedAt` 与回包 `Date.now()` 传入 `recordRelayAssistant`，reasoning / tool_call part 落 `startedAt`/`endedAt`；`recordRelayToolResults` 的 tool_result part 用「对应 tool_call 的 `endedAt` → 本次结果到达」作为往返 `startedAt`/`endedAt`。无上游事件时间时用接收顺序时间戳，保证 `durationMs` 可算。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` | `recordRelayAssistant` 增加 `startedAt`/`endedAt` 入参并落 part 计时；`stepIndex` 改走 `nextRelayStep`；`rebuildRelayTurn` 换轮时重置 `metadata.relayStep`；`buildRelayAssistantContent` 去掉工具调用回退；新增 `nextRelayStep`；`recordRelayToolResults` 补 tool_result `startedAt`/`endedAt` |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.spec.ts` | 新增用例：assistant stepIndex 按轮递增且换轮重置、无正文不回退 `[工具调用]`、tool_call part 带 `startedAt`/`endedAt` |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/components/agent-detail/session/derive.ts`（PLAN-0297 分支，未合并） | 见 §5 待办：`buildStep.reply` 过滤回退正文、`buildTurn` stepIndex 全 0 重排、`deriveTrajectory` user 标记/时长块门控 |

### 数据库 / Schema

无变更（`stepIndex`/`startedAt`/`endedAt` 均为 `agent_messages`/`agent_parts` 既有字段；新增的 `metadata.relayStep` 属 `agent_sessions.metadata` 内的动态字段）。

## 4. 验证结果

- [x] 单元测试通过：`jest llm-proxy.service.spec.ts` → **21 tests 全过**（含 1 条新用例）
- [x] TypeCheck 通过：`tsc -p apps/agents/tsconfig.app.json --noEmit` → exit 0
- [x] ESLint 通过：改动文件无告警
- [ ] 功能验证：需真实 relay 会话落库后核对前端（依赖 PLAN-0297 前端 + 新会话数据）

## 5. 遗留事项（前端 derive.ts 防御，待 PLAN-0297 跟进）

前端 `derive.ts` 位于 `PLAN-0297/feat/agent-session-detail-redesign` 分支（未合并），本轮无法在本分支改动。需在 PLAN-0297 跟进或待其合并后补，共 3 处（对应 REQ-0232 技术方案 §前端）：

1. `buildStep.reply`：`fromMessages` 过滤掉以 `[思考]` / `[工具调用]` 开头的回退正文；无正文时 `reply=''`（UI 显示「…」/「（无回复）」）。
2. `buildTurn` 兜底：若该轮所有非 user 消息 `stepIndex` 均为 0，按 `sequence`/时间顺序给 assistant 消息重排递增 `stepIndex`（parts 随 `messageId` 挂靠自动跟随）。
3. `deriveTrajectory`：`user` 记录标记「瞬时」（duration null 也进台账 + 概览图显示 1px 标记）；reasoning/tool 仅 `durationMs>0` 画时长块，否则进台账不画块。

## 6. 踩坑记录

- `metadata.relayStep` 是 per-turn 计数器：必须在「换轮」同一原子更新里重置为 0，否则步号会跨轮累积，前端「每轮步数」会失真。
- tool_result 的往返计时起点取「上一轮 tool_call part 的 `endedAt`」，因为 relay 的工具结果出现在**下一次**请求体里，此时 tool_call part 已落库，可直接按 `toolCallId` 反查其 `endedAt`。
