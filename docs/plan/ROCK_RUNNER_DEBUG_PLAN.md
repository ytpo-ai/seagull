# Plan: ROCK_RUNNER_DEBUG_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-20 |

## 2. 背景

Rock 已接入 DSH 与 OpenCode，`rock-tool-inventory`（执行器管理面板）的 `detect()` 已能探测「安装 + 启动」状态，但存在一处缺口：**只查状态，不做「实际调用」冒烟测试**。执行器（尤其 `dsh`）可能被检测为「已安装 + 运行中」，但真正委派任务时（`subagent-dsh-remote` 走 token→cookie→`session/create`→`session/prompt`）却失败，面板无感知、无排查入口。

需要一个「调试」入口：由专属助理（`assistant` preset，`tool-bash` + `tool-ask-user`）对单个执行器发起 LLM 调试循环，实际跑一次调用、诊断、尝试修复并回报。

## 3. 目标

1. 执行器检测列表的**每个执行器行**新增「调试」按钮。
2. 点击后专属助理针对该执行器做「走服务通信通道冒烟测试 → 诊断 → 修复 → 复测 → 回结构化 JSON」，禁止一次性 CLI 子进程冒烟。
3. 面板内联展示调试进度与结果，并可「查看会话」跳转专属助理会话看完整过程。
4. 面板 UI 遵循 `workspace/rock/docs/rules/UI.md`（复用 `ui-primitives` + `--dsw-*` token，文案 i18n）。

## 4. 执行步骤

1. [x] `rock-tool-inventory/types.ts`：新增 `DebugResult` / `DebugState`、`ToolDescriptor.serviceHint`。
2. [x] `detect.ts`：新增 `debugPrompt()`（服务通信通道，禁一次性子进程）/ `parseDebugResult()` 纯函数。
3. [x] `index.ts`：新增 `debugTool(id)` / `debugState()` Remote；`launchAssistant(prompt)` 泛化；`recordDetectEvent` 分流调试会话；`finalizeDebug()` 结算；`detect`/`debugTool` 互斥。
4. [x] `client/*`：每行「调试」按钮 + 调试进度行 + 结果行（`Tag` 成功/失败 + 结论 + 查看会话）；`locales.ts` 中英键；CSS token 化。
5. [x] 单测：`detect.spec.ts` 补 `debugPrompt` / `parseDebugResult` 用例；`tsc -b`（host + client）+ `oxlint` 通过。
6. [ ] 宿主机手动 boot 验证（专属助理 LLM 链路 + 面板交互）——依赖 seagull-cloud 路由与专属助理 agent 同步。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0100 | 执行器「调试」按钮 + 专属助理单工具 LLM 调试循环 | [REQ-0100_ROCK_RUNNER_DEBUG](../requirement/REQ-0100_ROCK_RUNNER_DEBUG.md) | in-review |

## 6. 关键影响点

- **Rock 仓库（`workspace/rock/packages/rock`）**：`rock-tool-inventory`（`types.ts` / `detect.ts` / `index.ts` / `client/*` + `locales.ts` + CSS + `tests/detect.spec.ts`）。
- **前端**：`ToolInventorySection.tsx` 每行「调试」按钮、调试进度/结果行、i18n、CSS token 化。
- **后端**：`debugTool()` / `debugState()` Remote、`ctx.on('session/event')` 分流调试会话、`agents.create` + `agentPresets.mount('assistant')` 拉起。
- **文档**：`docs/feature/CONNECTOR.md` 追溯表 + 本 plan + REQ-0100。

## 7. 风险与依赖

- **专属助理 LLM 可用性**：调试依赖 `seagull-cloud` 路由 + 专属助理 agent 已同步（`getAssistants()` 非空）；离线/未配 key 时降级为明确错误态。
- **「调通」口径**：统一走 Rock 与外部工具的**服务通信通道**（常驻 daemon/server），非一次性 CLI 子进程——`codex` 走 app-server daemon 的 unix socket、`dsh` 走 `dsh web` Host 的 HTTP Remote API、`opencode` 走本地 REST server（`pi`/`claude-code` 暂无 daemon）；每工具的服务通信方式经 `serviceHint` 注入调试 prompt；回写 JSON 由宿主严格校验，失败即降级为 `ok:false`。
- **会话可见性**：调试在真实专属助理会话中运行，attach 到工作区并暴露 sessionId 供「查看会话」跳转；每次调试复用一次性会话，避免污染会话列表。
- **并发互斥**：`detect`/`debugTool` 任一运行中即拒绝新运行，避免并发拉起多个助理会话。

## 8. 备注

- 分支：Rock 仓库 `rock/connector-client`；文档改动在 Seagull 仓库（本仓库）。
- UI 规范：`workspace/rock/docs/rules/UI.md`（复用 `ui-primitives` + `--dsw-*` token，禁裸 HTML）。
