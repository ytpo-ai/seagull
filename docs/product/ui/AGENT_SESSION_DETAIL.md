# Agent Session 详情 UI 描述（对话 / 轨迹 / 统计）

> 关联产品文档：`docs/product/AGENT_RUNTIME.md`（待补）· `docs/feature/AGENT_RUNTIME.md`
> 状态：⚠️ 待确认（草稿，持续优化中）
> 通用规则：`docs/rules/UI.md`（权威）· `docs/guide/FRONTEND_GUIDELINE.md`
> 参照：DSH 会话页三 Tab（`packages/client/ui-chat` / `ui-trajectory` / `client-ui-stats`）

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | `agent-session-detail`（文件名即标识） |
| 所属项目 | Seagull |
| Agent Name | B0005（lead） |
| Agent Session | （待 agent-session-recording 记录） |
| 创建日期 | 2026-12-13 |
| 最后更新 | 2026-12-13 |

## 1. 背景与目标

Agent 详情页的 Session 详情，当前是「消息卡片堆叠」（每条消息一张卡 + 一堆 badge + 正文/原始信息/parts 三层折叠），信息噪声大、没有「轮次 / 步骤」的心智，也没有「哪里耗时最多」的观测视角。

目标：对齐 DSH 会话页的**三 Tab 信息架构**，面向「**回看 session 历史**」的只读场景（无对话输入框）：

- **对话**：按轮次读历史（用户输入 + 过程折叠 + 轮次回复）。
- **轨迹**：看执行流程与耗时分布（顶部概览图一眼定位最耗时环节）。
- **统计**：看轮次/步骤两级的用量与耗时数字。

## 2. 页面定位与入口

| 项 | 值 |
|---|---|
| 路由 | 抽屉：`/agents/:agentId?tab=session`（默认）；独立页：`/agents/:agentId/sessions/:sessionId` |
| 菜单位置 | Agent 详情页 → Session Tab |
| 页面类型 | 详情（只读观测，无写操作、无输入框） |
| 权限 | 与 Agent 详情一致（`GET /agents/runtime/sessions/:id`） |

## 3. 页面结构（自上而下）

```
[右侧抽屉（默认）  ⇄  独立全屏页（右上「全屏打开」切换）]
├── 头部：Session 标题 + ID（可复制）+ 来源 + 刷新 + 「全屏打开」 + 关闭
├── 汇总条（横排读数，删除「状态/类型」卡片）：
│       总轮次 · 总步骤 · 工具调用次数 · 总 token · 缓存命中 71% · 总费用 · 最近活跃
├── Tab：对话 | 轨迹 | 统计
│   ├── 对话（§4）
│   ├── 轨迹（§5）
│   └── 统计（§6）
└── 四态：加载 / 空（暂无消息） / 错误（可重试） / 无权限
```

## 4. 对话 Tab（读历史）

- **单列 turn 时间线**（无输入框）。
- 每轮 = **用户输入（右对齐气泡）+ 过程折叠 + 轮次回复（左对齐）**。
- **过程折叠规则**：执行中（存在 `streaming`/`running` 消息）→ 过程展开；落定（全部 `completed`/`closed`）→ 折叠成一行「思考 N · 工具 M · 用时 X」+ chevron，点击手动展开/收起。
- 轮内「思考 + 工具调用」作为过程内联展示（思考为中性灰引用块，工具调用为可展开行，见轨迹 Tab 的同款样式）。
- 回复正文：assistant 文本（markdown 渲染，若引用 `MarkdownText` 原语）。

## 5. 轨迹 Tab（执行流程 + 耗时）

- **顶部概览图（核心）**：横向时间轴，三泳道 `输入 / 思考+回复 / 工具`；
  - 每个色块 = 一条记录，**长度 = 实际耗时**；一眼看出哪一步最耗时。
  - 交互（对齐 DSH `TrajectoryTimeline`）：拖拽框选范围、滚轮缩放、右键平移、Esc 复位、双击复位；点击色块聚焦下方台账对应行。
  - 无计时数据时显示「无计时数据」（不画空图）。
- **下方台账（记录流）**：按 `turn → step` 排列的记录行：
  - kind 色标：`系统=中性 / 用户=蓝 / 思考=中性 / 工具=琥珀 / 回复=品牌色 / 错误=红`；
  - 工具调用行可展开 → 参数（`tool_call.input`）+ 结果（`tool_result.output`，按 `toolCallId` 配对）。
- 布局：概览图 sticky 在台账上方；台账行高紧凑（≈36–40px），`tabular-nums` 对齐耗时列。

## 6. 统计 Tab（轮次 / 步骤两级数字）

- **两级表**：轮次行（该轮合计，可展开）→ 步骤行（该步）→ 单步工具详情（手风琴）。
- 列（按 seagull 现有数据能力，缺的标 `—`）：

  | 列 | 口径 |
  |---|---|
  | 轮次 / 步骤 | 轮次行 = 该轮合计；步骤行 = 单步 |
  | 触发 | 用户输入正文（截断，hover 全文）；自动触发显示来源标签 |
  | 执行内容 | 工具名 × 次数 + `+行/−行`（edit/write）等摘要 |
  | 上下文 | 该步 input tokens |
  | 输出 | 该步 output tokens |
  | 缓存命中 % | `cacheRead / (input + cacheRead + cacheWrite)`，分母 0 → `—` |
  | 工具用时 | 该步 `tool.call→tool.result` 时长之和 |
  | 总用时 | 该步 `step.start→step.complete`（缺省退化消息时间戳差值） |

- **总用时组合条**：首 token / 生成 / 工具 / 其余 分段（**seagull 暂缺 TTFT/解码拆分**，此条 v1 只画「工具 / 其余」两段，其余标 `—`；TTFT/解码依赖 PLAN-0296 数据增强后补）。
- 底部工具条：`显示合计行`（本窗口合计）开关 + `展开全部/折叠全部`。
- 时间值本地化 + `tabular-nums` + 千分位；进行中用 `≥`，未知用 `—`。

## 7. 汇总条与视觉/文案规范

- 汇总条（对齐 DSH composer 统计 pill 观感）：`总轮次 · 总步骤 · 工具调用次数 · 总 token · 缓存命中 71% · 总费用`，缓存命中固定**百分数**；数据由前端从 `messages + parts` 派生。
- 语义色：`用户=蓝 / 回复=品牌主色 / 思考=中性灰 / 工具=琥珀 / 错误=红 / 成功=绿`（禁硬编码色值，走 Tailwind 语义类）。
- 数字 `tabular-nums` + 千分位；时间本地化可读；枚举/角色映射中文标签（不显示英文原值/id）。
- 状态只读、无提交操作；刷新用头部图标按钮，含 loading 态。

## 8. 数据契约（草案，以 requirement 开发文档为准）

- 读取：复用 `GET /agents/runtime/sessions/:id`（已返回 `messages` + `parts`，含 `turn/stepIndex/tokens/cacheRead/cacheWrite/parts(type, toolCallId, startedAt, endedAt)`）。
- 前端派生（新增 `derive.ts`）：`deriveSessionTurns` / `deriveSessionSummary` / `cacheHitPercent`。
- 依赖数据质量：`turn/step/toolCallId/step_start·step_finish` 的完备性（`PLAN-0296` 后续增强；缺字段容错为 `—`）。

## 9. 边界与后续（Deferred）

- **本界面负责**：Session 详情三 Tab 视图 + 汇总条 + 抽屉/独立页双形态。
- **本界面不负责**：Session 列表/筛选（`SessionTab` 现有）、后端轨迹数据增强（`PLAN-0296`）、对话输入框（seagull 为只读历史）。
- **Deferred**：大 session 分页加载、轨迹概览图动画打磨、TTFT/解码用时（依赖 PLAN-0296）。
