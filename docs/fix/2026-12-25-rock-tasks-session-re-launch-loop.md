# Fix 记录：Rock 自动拉起会话无限重派发（fire-and-forget 委托 + turn/end 去重失效）

## 1. 基本信息

- 标题：Rock 自动拉起会话无限重派发（fire-and-forget 委托 + turn/end 去重失效）
- 日期：2026-12-25
- 负责人：Van（lead）
- 关联 Plan：无
- 关联 Requirement：[REQ-0260 Rock 专属助理自动派发](../requirement/REQ-0260_ROCK_ASSISTANT_AUTO_DISPATCH.md)
- 所属 Feature：[ROCK_TASKS（Rock 任务面板）](../feature/ROCK_TASKS.md)
- 所属项目：Seagull + Rock
- 内部编号：`2026-12-25-rock-tasks-session-re-launch-loop`
- Agent Name：dsh
- Agent Session：session-b401939f-abf7-42a3-9f9b-804b4af4f47f
- 是否落盘（用户确认）：是

## 2. 问题现象

- 用户侧表现：通过 rock 派发 PLAN-0307 的两个开发任务（REQ-0263 → B0012/opencode、REQ-0264 → B0008/dsh）后，rock 端反复创建会话，DSH 端（:3080 Host）也持续出现新会话，且会话数量不断增长，最终只能手动停止 rock 服务。
- 触发条件：任务处于 `in-progress` 且已填 `executorId`，rock 的 `rock-tasks` 自动拉起轮询（默认 60s）持续运行。
- 影响范围：rock 工作台 + 各执行器（DSH/opencode/codex）会话累积；旧会话不被销毁，持续占用执行器与 LLM 配额。
- 严重程度：高

## 3. 根因分析

- 直接原因：`rock-tasks` 的去重 Map `taskSessions`（taskId → 委托 shell 会话 id）在**委托 shell 的 `turn/end` 事件里被清空**；而 thin-relay 委托（`@deepseek-ai/dsh-tool-subagent` 注册的 `subagent` 工具）是 **fire-and-forget**——工具 `execute` 调 `subagents.startActivation(...)` 后立即返回 `{ kind:'activation', name }`，真正的执行在后台子代理里跑几分钟，结果稍后以 completion notice 触发 shell 的第二个 turn。

  于是：shell 第一个 turn 约 3 秒就结束（派发即结束）→ `taskSessions` 被清空 → 下一轮 60s `pollOrchestration` 看到任务仍 `in-progress`、又不在 `taskSessions` → 再次 `autoLaunchTaskSession` → 拉起新的 shell + 子代理 + 执行器会话 → 循环累积。

- 深层原因：`taskSessions` 的去重语义被绑定在「shell turn 生命周期」上，但 fire-and-forget 委托下 shell turn 结束 ≠ 执行结束。执行结束的权威信号是**任务离开 `in-progress`**（子代理通过 MCP `task_update` 置 `bot-completed` 等），而不是 shell 的 `turn/end` / `session/disposed`。

- 相关模块/文件：
  - `rock/packages/rock/rock-tasks/src/index.ts`（`pollOrchestration` / `autoLaunchTaskSession` / `trackActiveSession` / `forgetSession`）
  - `rock/packages/subagent/tool-subagent/src/index.ts`（fire-and-forget `subagent` 工具）
  - `rock/packages/subagent/subagent-dsh-remote/src/run.ts`（`teardown` 明确「Host 及其 session persist by design」）

## 4. 修复动作

- 修复方案：`taskSessions` 绑定**不再**在 shell `turn/end` 或 `session/disposed` 时清空；只保留单飞编排绑定 `orchestrationSessionId` 的清空。执行绑定的唯一释放点是 `pollOrchestration` 开头的「任务离开 in-progress」清理（已存在），即执行绑定跟随**任务状态**而非 shell 生命周期。

- 代码改动点（`rock/packages/rock/rock-tasks/src/index.ts`）：
  - `trackActiveSession()`：删除清 `taskSessions` 的 for 循环，保留 `orchestrationSessionId` 清空，并补充 JSDoc 说明为何不放行。
  - `forgetSession()`：删除清 `taskSessions` 的 for 循环，保留 `orchestrationSessionId` 清空。

- 回归测试（`rock/packages/rock/rock-tasks/tests/orchestration.spec.ts`）：
  - 修正原「execution turn 结束后下一轮重新拉起」的错误断言 → 改为「turn/end 后仍不重新拉起」。
  - 新增用例「仅在任务离开 in-progress 时释放执行绑定」：fire-and-forget turn/end 不重拉；任务转 `bot-completed` 释放绑定；任务回到 `in-progress`（reprocess）允许重新拉起。

- 兼容性处理：无外部契约变化；`taskSessions` 仍为内存 Map（rock 重启后自然清空，重启后对仍 in-progress 的任务至多重拉一次，不再逐分钟累积）。

## 5. 验证结果

- 验证步骤：`pnpm exec vitest run packages/rock/rock-tasks/tests/`。
- 验证结论：通过
- 测试与检查：5 个测试文件 46 用例全绿（含修正与新增加固用例）；lint（lefthook pre-commit）无告警。

## 6. 风险与后续

- 已知风险：若后台子代理执行失败且**未**通过 MCP 回报（任务长期滞留 `in-progress`），修复后该任务不会被 60s 轮询自动重拉，会「卡住」。这是有界的（单任务卡住，非会话爆炸），且云端已有 `sweepStalled` 兜底；如需自动重试可后续给 `autoLaunchTaskSession` 加失败冷却（cooldown）或监听子代理 completion 结果。
- 后续优化：
  1. `taskSessions` 持久化（当前内存态，rock 重启丢绑定）。
  2. 在子代理 completion notice（shell 第二个 turn 结束）处做更精确的「执行结束」信号，替代纯任务状态判定。
  3. `autoAssignEnabled=false` 时 `autoLaunchTaskSession` 仍会重拉 in-progress 任务——评估是否需要在自动派发关闭时也收敛自动拉起行为。
- 是否需要补充功能文档/API文档：否
