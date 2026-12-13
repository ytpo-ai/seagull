# Plan: Agent Session 详情重构（对话 / 轨迹 / 统计 三 Tab）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0297 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md) |
| 所属项目 | Seagull |
| Agent Name | B0005（lead） |
| Agent Session | （待 agent-session-recording 记录） |
| 关联 Commit | `99372b2c docs(plan): PLAN-0297 Agent Session 详情重构 plan + requirement + UI 文档` |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-12-13 |

## 2. 背景

Agent 详情页 Session 详情当前是「消息卡片堆叠」（`SessionDrawer.tsx`）：每条消息一张卡 + 角色/状态/finish/token/cost 一堆 badge + 正文/原始信息/parts 三层折叠。信息噪声大、没有「轮次 / 步骤」心智、也没有「哪里耗时最多」的观测视角。

对齐 DSH 会话页的**三 Tab 信息架构**，面向「**回看 session 历史**」的只读场景（无对话输入框）。

## 3. 目标

1. 三 Tab：**对话**（读历史）/ **轨迹**（流程 + 耗时）/ **统计**（轮次步骤数字）。
2. 汇总条：删「状态/类型」，加 总轮次 / 总步骤 / 工具调用次数 / 总 token / 缓存命中%（百分数）/ 总费用。
3. 抽屉默认 + 独立路由页双形态。
4. **纯前端派生，后端零改动**。

## 4. 执行步骤

1. [ ] 派生层 `session/derive.ts`（turn/step/tool 聚合 + cacheHit + 汇总）
2. [ ] 对话 Tab `ConversationView.tsx`
3. [ ] 轨迹 Tab `TrajectoryView.tsx`（概览图 + 台账）
4. [ ] 统计 Tab `StatsView.tsx`（轮次/步骤两级表）
5. [ ] 汇总条 + 抽屉三 Tab + 「全屏打开」
6. [ ] 独立路由页 + 共享面板 `SessionDetailPanel.tsx`
7. [ ] 清理 `useSessionState` + 四态覆盖 + lint/build 通过

## 5. 文件级实施指导

> development 在独立 session 执行；以下逐文件说明为唯一上下文来源。UI 细节以 `docs/product/ui/AGENT_SESSION_DETAIL.md` 为准。

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/frontend/src/components/agent-detail/session/derive.ts`（新增） | 前端聚合层：从 `messages + parts` 派生 turn/step/tool 层级与汇总 | `cacheHitPercent(tokens): number\|null`（`cacheRead/(input+cacheRead+cacheWrite)`，分母 0→null）；`deriveSessionTurns(messages, parts): SessionTurn[]`（messages 按 `turn` 分组，parts 按 `messageId` 归并 `reasoning/tool_call/tool_result`，`toolCallId` 配对，聚合 `steps/toolCallCount/tokens/cacheHitPercent/durationMs`）；`deriveSessionSummary(...): SessionSummary`（`{turns,steps,toolCalls,totalTokens,cacheHitPercent,totalCost,totalDurationMs}`） | 缺字段容错为 `—`；工具次数按 `toolCallId` 去重；缓存命中为百分数 |
| `session/ConversationView.tsx`（新增） | 对话 Tab：单列 turn 时间线，无输入框 | 组件 props：`{turns: SessionTurn[]}`；用户输入右对齐气泡、assistant 回复左对齐；过程折叠（执行中展开、落定折叠成「思考 N · 工具 M · 用时 X」+ chevron，手动展开） | 折叠规则正确；无输入框；正文 markdown 渲染 |
| `session/TrajectoryView.tsx`（新增） | 轨迹 Tab：顶部概览图（时间轴，色块长=耗时，三泳道 输入/思考+回复/工具）+ 下方台账（turn→step 记录行，kind 色标，工具可展开参数/结果） | 概览图数据：每条记录 `{kind, startedAt, durationMs}`，泳道映射 user/assistant/tool；交互：拖拽框选/滚轮缩放/点击聚焦台账行；缺计时显示「无计时数据」 | 概览图按耗时画块；工具行可展开 input/output；色标语义正确 |
| `session/StatsView.tsx`（新增） | 统计 Tab：轮次/步骤两级表 + 单步工具详情手风琴 | 列：轮次步骤/触发/执行内容/上下文(input tok)/输出(output tok)/缓存命中%/工具用时/总用时；轮次行可展开步骤；总用时组合条 v1 只画「工具/其余」两段 | 缓存命中=百分数；进行中 `≥`、未知 `—`；`tabular-nums`+千分位 |
| `session/SessionDetailPanel.tsx`（新增） | 共享面板：汇总条 + 三 Tab，抽屉/独立页复用 | props：`{agentId, sessionId}`；内部调 `useSessionState` + 派生 | 抽屉与独立页渲染一致 |
| `pages/SessionDetailPage.tsx`（新增） | 独立页：全屏布局 + 返回按钮，读 `useParams` 的 `agentId/sessionId` | 复用 `SessionDetailPanel` | 可深链访问、返回 Agent 详情 |
| `SessionDrawer.tsx`（修改） | 汇总条（删「状态/类型」卡片）+ 三 Tab + 右上「全屏打开」；删除旧消息卡片堆叠 | 头部用 `deriveSessionSummary`；「全屏打开」`navigate(\`/agents/\${agentId}/sessions/\${sessionId}\`)` | 汇总条字段齐全；Tab 切换正确 |
| `hooks/useSessionState.ts`（修改） | 移除废弃 `expandedSessionRawInfoIds/PartsIds/PartContentIds/groupedSessionMessages`，暴露派生 memo 结果 | 保留 `sessionDetailQuery` 等；新增 `turns/summary` memo | 无废弃状态残留；lint 通过 |
| `App.tsx`（修改） | 新增路由 `/agents/:agentId/sessions/:sessionId` | `<Route path="..." element={<ProtectedRoute><SessionDetailPage/></ProtectedRoute>} />` | 路由可达、受保护 |
| `agent-detail/index.ts`（修改） | 导出新组件 | 导出 `SessionDetailPage`（或 `SessionDetailPanel`） | 无循环依赖 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0230 | Agent Session 详情三 Tab 重构（对话/轨迹/统计 + 汇总条 + 抽屉/独立页） | [REQ-0230_AGENT_SESSION_DETAIL_REDESIGN](../requirement/REQ-0230_AGENT_SESSION_DETAIL_REDESIGN.md) | done |
| REQ-0231 | Session 详情二轮 UI 优化（中文文案/会话ID/筛选/汇总条/折叠/抽屉宽度） | [REQ-0231_AGENT_SESSION_DETAIL_UI_POLISH](../requirement/REQ-0231_AGENT_SESSION_DETAIL_UI_POLISH.md) | done |
| REQ-0232 | Session 详情轨迹数据修复（relay step号/回复/计时 + 前端派生防御） | [REQ-0232_AGENT_SESSION_DETAIL_TRACE_FIX](../requirement/REQ-0232_AGENT_SESSION_DETAIL_TRACE_FIX.md) | draft |

## 7. 关键影响点

- **后端**：无。
- **前端**：`SessionDrawer` / `useSessionState` / `App.tsx` 重构 + 4 个新组件 + 1 个派生层 + 1 个新页面。
- **数据库**：无。
- **API**：复用 `GET /agents/runtime/sessions/:id`，无新增。
- **文档**：`docs/product/ui/AGENT_SESSION_DETAIL.md`（新建）+ 本 plan + requirement。

## 8. 风险与依赖

- PLAN-0296（轨迹数据一步到位入库）已 **done**：`turn/step/toolCallId` 数据已对齐，派生层可直接用。
- seagull 暂缺 TTFT/解码拆分：统计「总用时组合条」v1 只画「工具/其余」两段，其余标 `—`（Deferred，依赖后续数据增强）。
- 大 session 前端派生计算量：先全量 `useMemo`；性能不达标再分页（Deferred）。

## 9. 备注

- UI 设计文档（用户持续优化中）：`docs/product/ui/AGENT_SESSION_DETAIL.md`。
- 编号说明：`builtin.work.number.reserve` 计数器陈旧（返回已占用的 PLAN-0003/0004），本 plan 按回退协议取 `docs/plan/_INDEX.md` max+1 = PLAN-0297。

## 10. 二轮 UI 优化（enhance）

REQ-0230 开发完成后，用户反馈 UI 效果一般，新增 REQ-0231 做二轮优化。文件级改动：

| 文件 | 改动要点 |
|---|---|
| `AgentDetail.tsx` / `SessionTab.tsx` / `SessionDrawer.tsx` / `SessionDetailPanel.tsx` / `SessionDetailPage.tsx`（及 `LogTab.tsx` 如涉及） | 用户可见 `Session` 文案统一改为「会话」（标题/placeholder/空态/错误态/aria-label）；代码标识符（组件名/hook/类型）不动 |
| `SessionDrawer.tsx` + `SessionDetailPanel.tsx` | 抽屉 header 移除「详情 ID」pill；会话 ID 恢复为独立一行（全量 ID，mono 字体 + 复制按钮），放在汇总条上方 |
| `SessionTab.tsx` | 筛选区保留「关键字搜索 / 会话 ID / 清除」；「仅看 LLM Proxy」toggle 按钮 → 「来源」`<select>` 下拉（全部来源 / LLM Proxy，绑定 `sessionSource`） |
| `SessionDetailPanel.tsx` | 汇总条去「每项一个标签」：计数合并「X 轮 · Y 步 · Z 次工具」，用量合并「N Tok · X% 缓存命中」；token 使用细节（输入/输出/推理/缓存读/缓存写/合计）独立显示；总费用·最近活跃单独一行 |
| `derive.ts` | `SessionSummary` 补充 `reasoningTokens: number`（`deriveSessionSummary` 已计算、未暴露） |
| `ConversationView.tsx` | ① 用户气泡 `bg-blue-600 text-white` → 淡色（`bg-blue-50 text-blue-900 ring-1 ring-blue-200/60`）+ `max-h-40 overflow-y-auto`；② 思考块改 `ReasoningRow`（默认折叠）；③ assistant 回复去掉 `bg-slate-100 rounded-2xl shadow-sm` 气泡外壳，直接 `<MarkdownPreview>` 纯文本 |
| `TrajectoryView.tsx` | reasoning 记录行（现 `truncate` 不展开）→ 可点击展开（`ReasoningRow`） |
| 新增 `session/ReasoningRow.tsx` | 思考折叠行：默认折叠、点击展开、内容 `max-h-48 overflow-auto`（样式对齐 `ToolCallRow`，中性灰配色） |
| `SessionDrawer.tsx` | 抽屉宽度 `w-[96vw] max-w-4xl` → `w-2/3`（去掉 max-w） |
