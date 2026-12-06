# Requirement: REQ-0100_ROCK_RUNNER_DEBUG

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0100 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_RUNNER_DEBUG_PLAN](../plan/ROCK_RUNNER_DEBUG_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-review |
| 创建日期 | 2026-11-20 |
| 最后更新 | 2026-11-20 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

`rock-tool-inventory` 的 `detect()` 只探测「是否安装」与「是否启动」，从不做「实际调用一次」的冒烟测试。因此执行器（尤其 `dsh`）可能被检测为「已安装 + 运行中」，但真正委派任务时（`subagent-dsh-remote` 走 token→cookie→`session/create`→`session/prompt`）却失败，面板无感知、无排查入口。

### 2.2 目标

1. 在执行器检测列表的**每个执行器行**新增「调试」按钮。
2. 点击后由专属助理（`assistant` preset，`tool-bash` + `tool-ask-user`）发起一次**针对该执行器**的 LLM 调试循环：实际走 Rock 与该工具的服务通信通道（常驻 daemon/server）冒烟测试 → 诊断失败 → 尝试修复（必要时用 `ask-user` 请求人工操作）→ 复测 → 回结构化 JSON。**禁止**用一次性 CLI 子进程冒烟。
3. 面板内联展示调试进度（当前 shell 命令）与结果（通过 / 未通过 + 结论），并可「查看会话」跳转专属助理会话看完整过程。

### 2.3 验收条件

- [ ] `rock-tool-inventory` 暴露 `debugTool(id)` / `debugState()` Remote；`DebugState` 含 `running` / `toolId` / `sessionId` / `result` / `progress` / `error`。
- [ ] 调试 prompt 要求对**单个**执行器输出严格 JSON（`{ ok, summary, diagnostic }`），宿主严格解析；解析失败降级为 `ok:false` 且不抛。
- [ ] 每个已安装/运行中的执行器行有「调试」按钮；调试中该行显示「调试中…」且其余调试/检测按钮禁用（互斥，避免并发拉起多个助理会话）。
- [ ] 面板内联展示调试进度与结果（`Tag` 成功/失败 + 结论 + 查看会话）。
- [ ] 缺省/离线降级：`agents`/`agentPresets` 缺省或 LLM 失败时返回明确错误态，不静默。
- [ ] 文案走 `locales.ts`（中英）；CSS 走 `--dsw-*` token；复用 `ui-primitives`（`Button`/`Tag`）。

## 3. 技术方案摘要

复用 `detect()` 的既有模式，新增单工具调试链路：

- **状态模型**：新增 `DebugResult`（`id`/`ok`/`summary?`/`diagnostic?`/`finishedAt?`）与 `DebugState`（`running`/`toolId?`/`sessionId?`/`result?`/`progress`/`error?`）。
- **探测服务**：`debugTool(id)` 校验工具 id → 拉专属助理（`launchAssistant(debugPrompt(tool))`，复用 `assistant` preset + `seagull-cloud`/`seagull-relay` + 专属助理 agentId）→ 事件记录经 `ctx.on('session/event')` 分流到调试会话 → `turn/end` 时 `parseDebugResult()` 回写结果。
- **纯函数**：`debugPrompt(tool)` 生成「冒烟测试 → 诊断 → 修复 → 复测 → 回 JSON」提示；`parseDebugResult(text, tool)` 解析并降级。
- **互斥**：`detect()` 与 `debugTool()` 互斥（任一运行中即拒绝新运行），避免并发拉起多个助理会话。

### 影响范围

- **Rock 仓库**：`rock-tool-inventory`（`types.ts` / `detect.ts` / `index.ts` / `client/*` + `locales.ts` + CSS + `tests/detect.spec.ts`）。
- **Seagull 后端**：无。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0100_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 专属助理路由见 `workspace/rock/packages/api/session-controller/src/agent.ts` 的 `ROCK_ASSISTANT_PRESET`。
- `assistant` preset 定义见 `workspace/rock/packages/bundle/rock-app/cordis.patch.yml`（`tool-bash` + `tool-ask-user`）。
- 调试 JSON schema 由宿主定义，助理仅回填；禁止助理自由发挥字段。
- 「调通」口径 = Rock 与外部工具的**服务通信通道**（常驻 daemon/server），**非一次性 CLI 子进程**：`codex` 走 app-server daemon 的 unix socket、`dsh` 走 `dsh web` Host 的 HTTP Remote API（token→cookie→session API）、`opencode` 走本地 REST server（Basic 鉴权）；`pi`/`claude-code` 当前无 daemon，`serviceHint` 缺省。每工具的服务通信方式经 `ToolDescriptor.serviceHint` 注入调试 prompt。
