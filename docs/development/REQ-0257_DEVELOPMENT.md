# Development: REQ-0257_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0257_DEVELOPMENT |
| 关联 Requirement | [REQ-0257](../requirement/REQ-0257_ROCK_ASSISTANT_ORCHESTRATION.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) / [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [TASK_MANAGEMENT_OPTIMIZATION_PLAN](../plan/TASK_MANAGEMENT_OPTIMIZATION_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | opencode |
| Agent Session | ses_d65ced0bdffeRZfT4rGmUeco2Y |
| 开发日期 | 2026-12-22 |
| 状态 | 已完成 |

## 2. 实现摘要

thin-relay「壳」会话与「执行身份」解耦：壳会话改由员工「个人专属助理」启动，执行 bot 只在子执行器（Codex/DSH/OpenCode）里执行任务，不再拥有壳会话。

核心思路：`AgentOptions` 新增 `executionBotId` 字段承载「执行 bot 身份」，与 `agentId`（壳身份）解耦。`launchSession` 把壳的 `agentId`/`model`/`sessionId` 前缀从执行 bot 改为专属助理（无助理时回退执行 bot），同时显式写入 `executionBotId = 执行 bot`；委派层的 `parentAgentOptionsForDelegation` 通过 `...createdOptions` 透传该字段，三个外部执行器（codex/dsh-remote/opencode）改用 `executionBotIdOf()` 解析执行身份（含 model 路由），不再从壳的 `agentId` 继承。`registerSession` 仍按 `agentBotId = 执行 bot` 关联会话-任务-执行 bot，任务事件照旧可追踪执行轨迹。

## 3. 代码改动点

### Rock（rock 仓库）

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/core/agent/src/runtime-types.ts` | `AgentOptions` 新增 `executionBotId?: string`（壳/执行身份解耦的透传字段，随 `...createdOptions` 自动传播给子代理） |
| `rock/packages/subagent/subagent/src/child-agent.ts` | 新增导出 `executionBotIdOf(options)`：显式 `executionBotId` 优先，否则回退壳自身 `agentId` |
| `rock/packages/subagent/subagent/src/index.ts` | 导出 `executionBotIdOf` |
| `rock/packages/rock/rock-tasks/src/index.ts` | `launchSession()`：新增 `resolveAssistantId()`（`seagullIdentity.getAssistants()[0]` 取当前员工助理）；壳 `agentId`/`model`/`sessionId` 前缀改用助理（无助理回退执行 bot）；`agentOptions` 新增 `executionBotId = 执行 bot` |
| `rock/packages/subagent/subagent-opencode/src/index.ts` | `resolveAgent()` 改用 `executionBotIdOf(parentAgentOptionsForDelegation(...))` 解析执行身份（relay agent id） |
| `rock/packages/subagent/subagent-codex/src/index.ts` | 新增私有 `resolveBotModel()`；`start()` 改用 `executionBotIdOf()` 解析执行 bot，model 用 `resolveBotModel(executionBotId) ?? parentOptions.model`，provider 用执行 bot id + 工号 |
| `rock/packages/subagent/subagent-dsh-remote/src/index.ts` | 新增私有 `resolveBotModel()`；`start()` 改用 `executionBotIdOf()` 解析执行 bot，relay route 用执行 bot id + 模型 + 工号 |

### 测试

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-tasks/tests/dispatch.spec.ts` | `mountController` 支持 `assistants` 与按 id 解析 `modelOf`；新增 3 用例：壳=助理/执行=bot、无助理回退执行 bot 为壳 |
| `rock/packages/subagent/subagent/tests/child-agent.spec.ts` | 新增 `executionBotIdOf` 3 用例（显式执行 bot 优先 / 回退壳身份 / 均缺省返回 undefined） |

### 前端 / 数据库

无。

## 4. 验证结果

- [x] 单元测试通过：`rock-tasks` + `subagent` + `subagent-opencode` + `subagent-dsh-remote` 四个测试目录共 36 文件 / 584 用例全绿。
- [x] TypeCheck 通过：`pnpm run typecheck` 5 个 gate 全过（含 host aggregate check）。
- [x] 新增用例验证壳/执行身份解耦：`created.agentOptions` 断言 `agentId`=助理、`executionBotId`=执行 bot、`model`=助理模型；`sessionId` 前缀含助理。
- 注：`subagent-codex` 测试套件存在 12 个与本需求无关的既有失败（诊断消息格式化 / transport 错误文案，stash 回退验证 HEAD 亦失败），非本次引入。

## 5. 踩坑记录

- 仅解耦 `agentId` 不够：codex/dsh-remote 二者都从 parent 继承 `agentId` **和** `model`，若只改 `agentId` 而 `model` 仍走壳，子执行器会选错上游模型。故子执行器侧同时用 `executionBotIdOf()` 重算执行 bot 的 model 与 provider。
- `modelOf()` 恒返回非空（无投影时返回 `defaultModel` 占位），因此 `resolveBotModel()` 的 `?? parentOptions.model` 兜底仅在 `seagullIdentity` 服务缺失时生效，属防御性回退而非正常路径。
- `exactOptionalPropertyTypes` 下，测试里 `{ agentId: undefined }` 不可赋给 `AgentOptions`，改为只测 `{}` 用例（`executionBotIdOf({})` 返回 undefined）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
