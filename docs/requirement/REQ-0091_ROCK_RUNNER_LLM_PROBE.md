# Requirement: REQ-0091_ROCK_RUNNER_LLM_PROBE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0091 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_RUNNER_PROBE_LLM_PLAN](../plan/ROCK_RUNNER_PROBE_LLM_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-19 |
| 最后更新 | 2026-11-19 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

`rock-tool-inventory` 当前用宿主进程直接 `execFile(cmd, ['--version'])` 探测执行器，只返回 `installed` / `version`：

- 无「启动状态」（长驻服务/daemon/监听端口是否在跑）。
- 不走专属助理 LLM（`assistant` preset，`tool-bash` shell），无推理/组合命令能力。
- 无探测过程记录，无法支撑前端展示。

### 2.2 目标

1. 扩展 `ToolStatus`：新增 `running`（是否启动）、`lastCheckedAt`、`detectedBy`（`probe` 快检 / `assistant` LLM）。
2. 新增专属助理探测服务 `detect()`：拉起 `assistant` preset agent（`seagull-cloud` + `seagull-relay` + 专属助理 agentId），提交结构化探测 prompt（检测每个执行器安装 + 启动，回结构化 JSON），宿主校验解析后回写状态。
3. 新增 `detectState()`：返回当前探测状态（`running` / `sessionId` / `statuses` / `records` / `error`），供前端轮询展示。
4. `ctx.on('session/event')` 记录探测会话的 `assistant.message` / `tool.call` / `tool.result` 为探测记录。
5. 探测结果回写 `installedTools()` 消费路径，`rock-bot-manager` 绑定选择器复用。

### 2.3 验收条件

- [ ] `ToolStatus` 含 `running` / `lastCheckedAt` / `detectedBy`，且 `installed` 向后兼容（`rock-bot-manager.installedTools()` 不破）。
- [ ] `detect()` 通过 `agents.create` + `agentPresets.mount('assistant')` 拉起专属助理，`agentOptions` 为 `seagull-cloud`/`seagull-relay`/专属助理 agentId。
- [ ] 探测 prompt 要求对每个执行器输出结构化 JSON（安装 + 启动），宿主严格校验；解析失败降级为「仅安装」且不抛。
- [ ] `detectState()` 能返回探测过程（assistant.message / tool.call / tool.result）与最终 `ToolStatus[]`。
- [ ] 缺省/离线降级：`agents`/`agentPresets` 缺省或 LLM 失败时回退 `--version` 快检，明确错误态，不静默。

## 3. 技术方案摘要

复用 `rock-tasks.launchSession` + `work-records.ts` 的既有模式：

- **状态模型**：`ToolStatus` 增加 `running?: boolean`、`lastCheckedAt?: string`、`detectedBy?: 'probe' | 'assistant'`；`probeTool`（`--version` 快检）继续产出 `installed`/`version` 并标注 `detectedBy: 'probe'`。
- **探测服务**：`detect()` 用 `ctx.get('agents')` / `ctx.get('agentPresets')`（可选读取）创建专属助理会话；`agentOptions = { provider:'seagull-cloud', model:'seagull-relay', agentId }`；`setup` 内 `agentPresets.mount(agentCtx, 'assistant')`；`followup` 提交探测 prompt。
- **事件记录**：`ctx.on('session/event')` 将探测会话的 `assistant.message` / `tool.call` / `tool.result` 追加到内存记录队列；`detectState()` 读取。
- **JSON 回写**：探测 prompt 要求助理以指定 JSON 结构回传（`[{ id, installed, running, version? }]`）；宿主解析 `assistant.message` 中的 JSON，校验字段后回写 `statuses`；失败降级为快检结果。
- **结果回填**：`listTools()` 返回「快检 + 上次 LLM 探测合并」的结果；`rock-bot-manager.installedTools()` 继续读 `listTools()` 的 `installed`。

### 影响范围

- **Rock 仓库**：`rock-tool-inventory`（`types.ts` / `probe.ts` / `index.ts` + 新增探测/记录模块）、`rock-bot-manager`（`index.ts` 消费不变）。
- **Seagull 后端**：无。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0091_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 专属助理路由见 `workspace/rock/packages/api/session-controller/src/agent.ts` 的 `ROCK_ASSISTANT_PRESET`。
- `assistant` preset 定义见 `workspace/rock/packages/bundle/rock-app/cordis.patch.yml`（`tool-bash` + `tool-ask-user`）。
- 探测 JSON schema 由宿主定义，助理仅回填；禁止助理自由发挥字段。
