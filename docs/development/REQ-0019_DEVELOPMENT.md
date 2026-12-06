# Development: REQ-0019_CONNECTOR_HARNESS_DAEMON（harness 契约 + 常驻 daemon）

> 关联 Plan：`docs/plan/SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN.md` · Requirement：`docs/requirement/REQ-0019_CONNECTOR_HARNESS_DAEMON.md`
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0019_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 结论

落地形态 B 契约层 + 常驻 daemon（`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` §3.2/§3.3，P1+P2）：

- `HarnessPreset`（声明式）+ `ConnectorHarness`（在 M2 `AgentConnector` SPI 之上扩展 `wake/probe/terminate`）+ `HarnessTransport`（`in-process/http-own/acp/a2a` 预留）。
- `ConnectorHarnessRegistry`：按 `connectorType` 注册/解析（重复注册 fail-fast）。
- 常驻 `ConnectorDaemon`：`registerHarness` + session 所有权表 + `wake`/`probe` 委派 + `sweepStalled` 复用工作队列。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| 契约分层 | `HarnessPreset`（声明式）与 `ConnectorHarness`（代码级）分离，对齐 openrig preset + harness contract |
| 会话所有权表 | v1 进程内 `Map<sessionId, connectorType>`（单实例）；分布式持久化属 REQ-008 |
| wake/probe | 委派给对应 harness；缺 `wake`/`probe` 实现时降级（warn / idle） |
| transport 类型 | 独立 `HarnessTransport`（不破坏 M2 `AgentConnector.transport` 的 `http/in-process`） |

## 3. 实现改动

- `modules/connectors/contracts/harness.types.ts`：`HarnessPreset`/`ConnectorHarness`/`HarnessTransport`/`WakeMode`/`LiveActivity`。
- `modules/connectors/harness/connector-harness.registry.ts`。
- `modules/connectors/daemon/connector-daemon.service.ts`。
- `connectors.module.ts`：注册 registry + daemon。

## 4. 验证结果

- `connector-harness.registry.spec.ts` 5 用例通过：registry 注册/解析/重复抛错 + daemon wake 委派/probe 回退/未跟踪抛错/sweepStalled 委托。
- `build:agents` 编译通过；ESLint 通过。

## 5. 遗留 / 待确认

- **ACP/A2A transport**（P5）、**terminal-type wake**（预留字段未实现）。
- **harness 参考实现**：codex（cli-headless）/ opencode（http-own）尚未提供具体 harness 实现（属 REQ-008 + 后续）。
- **会话所有权表持久化**：进程内 Map，多实例需升级 Redis（REQ-008 分布式调度）。
