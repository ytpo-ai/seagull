# Plan: ROCK_TOOL_SERVICE_STATUS_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / 外部 agent 工具服务） |
| 需求管理 ID | —（本 plan 拆 2 个 requirement，见 §5） |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | draft |
| 优先级 | high |
| 创建日期 | 2026-11-25 |

## 2. 背景

Rock（员工本地工作台）委派任务给「外部 agent 工具」时，连接的是这些工具的**常驻 daemon/server**（非一次性子进程）：

| 工具 | 常驻服务通道 |
|---|---|
| `codex` | app-server daemon 的 unix socket（默认 `~/.codex/app-server-control/app-server-control.sock`，JSON-RPC） |
| `opencode` | v2 本地 REST server（`~/.local/state/opencode/service.json` 发现 url+password，Basic 鉴权） |
| `dsh` | 已运行的 `dsh web` Host HTTP Remote API（默认 `http://127.0.0.1:3080`，token 鉴权） |
| `pi` / `claude-code` | 暂无常驻服务 |

现状：`rock-tool-inventory` 已具备工具状态模型（[`ToolStatus`](../../workspace/rock/packages/rock/rock-tool-inventory/src/types.ts) 的 `installed` / `running` / `version` / `lastCheckedAt`）与每工具的 `serviceHint` 文案，但：

1. `installed` 只在 `listTools()`/`detect()` 时靠 `--version` 快探（按需）；
2. `running` **只靠专属助理 LLM 手动 `detect()` 探测**（[types.ts#L71「assistant detection only」](../../workspace/rock/packages/rock/rock-tool-inventory/src/types.ts#L71)）；
3. `serviceHint` 是纯文案，没有机器可读的「怎么连、怎么探活」规格。

因此目前**没有「每 N 秒自动直接探测外部工具服务是否在线」的能力**，工具服务掉线后 Rock 侧无感知，云端也不知道。

## 3. 目标

1. Rock 端周期（默认 10s，可配）对每个有常驻服务的工具做**传输层 liveness 探测**（unix socket 连接 / HTTP 可达），更新 `ToolStatus.running` + `lastCheckedAt`。
2. 探测结果在本地面板实时可见（online/offline + 最近检测时间）。
3. 探测结果上报 Seagull 云端并落库，供后续管理面查看（本次只落「接收 + 存储」+ 在 Rock 详情里回显，不做新管理 UI）。

## 4. 执行步骤

### 4.1 Rock 侧（`workspace/rock`，`rock-tool-inventory` 扩展）

1. [ ] 新增 `service-probe.ts`：`probeServiceLiveness(toolId, connection, timeoutMs): Promise<boolean>`，按 `toolId` 分发传输层 liveness 探测：
   - `codex`：unix socket 连接（`net.connect`，路径优先 `connection.url`，缺省 `~/.codex/app-server-control/app-server-control.sock`），短超时；
   - `opencode`：HTTP GET（url 优先 `connection.url`，缺省从 `~/.local/state/opencode/service.json` 发现；Basic 鉴权）；
   - `dsh`：HTTP GET（url 优先 `connection.url`，缺省 `ROCK_DSH_REMOTE_URL`/`http://127.0.0.1:3080`；token 鉴权）；
   - 其他（pi/claude-code）：返回 `false`（无常驻服务）。
2. [ ] 新增 `service-status.ts`：`ServiceStatusPoller`（仿 [`rock-heartbeat`](../../workspace/rock/packages/rock/rock-heartbeat/src/heartbeat.ts)）：`setInterval` + `unref` + best-effort，间隔 `pollIntervalMs`（默认 10000），每轮探测全部工具，产出 `{ id, running, lastCheckedAt }[]`。
3. [ ] `rock-tool-inventory/src/index.ts`：控制器新增 `serviceStatus` 内存态 + `pollIntervalMs`/`reportToolStatus`/`gatewayUrl` 配置；启动即挂 poller；每轮把结果合并进 `detectState().statuses`（`running` + `lastCheckedAt` + `detectedBy`），发射 `rock-tool-inventory/service-status` 事件；仅在状态变化时持久化到 `.rock/tool-inventory.json`（避免 10s 一次磁盘写）。
4. [ ] Remote 面：`detectState()` 合并周期探测结果；新增 `serviceStatuses()`（可选，返回最新在线快照）供前端即时拉取。
5. [ ] UI：`client/ToolInventorySection.tsx` 在 `detect.running` 之外，增加低频率 `setInterval`（如 10s）拉取 `detectState()` 刷新 `running`/`lastCheckedAt`；文案/i18n 走 `locales.ts`，样式复用 `--dsw-*` token。
6. [ ] 上报：控制器内（复用 `rockOnboarding.getRecord()` 的 baseUrl/key）在状态变化时 POST `{ tools }` 到 `${baseUrl}/v1/connectors/tool-status`（bearer connector key），best-effort；`reportToolStatus: false` 时关闭。

### 4.2 Seagull 侧（`app/backend/apps/agents`）

7. [ ] 新增 `connector-client-tool-status.schema.ts`：`{ clientId(unique), employeeId, tools: [{ id, running, version?, lastCheckedAt }], updatedAt }`，collection `connector_client_tool_statuses`。
8. [ ] `connector-client.service.ts` 新增 `reportToolStatus(clientId, employeeId, tools)`（按 clientId upsert）。
9. [ ] `connector-gateway.controller.ts` 新增 `@Post('tool-status')`：bearer key → `resolveClientByKey` → `reportToolStatus`；返回 `{ ok: true }`。
10. [ ] `connector-client.service.ts` 的 `getDetail()`（Rock 详情）回显该客户端最新工具状态（可选，最小改动）。

### 4.3 测试

11. [ ] Rock 单测：`service-probe`（mock socket/fetch，codex 可达/不可达、opencode/dsh HTTP 可达/鉴权失败）、`service-status` poller（interval 触发、best-effort、stop 清理）、`index` 合并/持久化/上报（mock fetch）。
12. [ ] Seagull 单测：`ConnectorGatewayController.tool-status`（鉴权失败 200 `{ok:false}`、成功 upsert）、`ConnectorClientService.reportToolStatus`（upsert 语义）。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0140 | Rock 外部工具服务状态周期探测 + 本地面板展示 | [REQ-0140_ROCK_TOOL_SERVICE_PROBE](../requirement/REQ-0140_ROCK_TOOL_SERVICE_PROBE.md) | draft |
| REQ-0141 | 外部工具服务状态上报 Seagull + 云端存储 | [REQ-0141_TOOL_SERVICE_STATUS_REPORT](../requirement/REQ-0141_TOOL_SERVICE_STATUS_REPORT.md) | draft |

## 6. 关键影响点

- **Rock 仓库**（`workspace/rock`，分支 `rock/connector-client`）：`rock-tool-inventory`（`types.ts` / 新增 `service-probe.ts` / 新增 `service-status.ts` / `index.ts` / `client/ToolInventorySection.tsx` / `client/locales.ts` / CSS）。
- **Seagull 后端**：`schemas/connector-client-tool-status.schema.ts`（新增）+ `modules/connectors/connector-client/connector-client.service.ts` + `modules/connectors/gateway/connector-gateway.controller.ts` + `modules/connectors/connectors.module.ts`（注册新 schema）。
- **数据库**：新增 collection `connector_client_tool_statuses`。
- **API**：新增 `POST /v1/connectors/tool-status`。
- **前端**：仅 Rock 本地面板（`rock-tool-inventory` client）；Seagull 管理 UI 本次不做。

## 7. 风险与依赖

- **探测不能阻塞工作台**：每个探测带短超时（默认 2000ms），失败静默降级（视为 offline），下一轮重试；poller `unref`，卸载清理定时器。
- **磁盘写频率**：仅状态**变化**时持久化，避免 10s 一次全量写；上报同样仅变化时 POST（或按可配间隔），降低云端写压力。
- **无常驻服务的工具（pi/claude-code）**：`probeServiceLiveness` 返回 `false`，`running` 不置 true，不参与「在线」判定，避免误报。
- **鉴权一致**：上报复用 connector key（bearer），与 `rock-heartbeat`/`gateway-reporter` 一致；无 key 时静默跳过。
- **dsh 探测依赖 token**：`dsh` 需 token（`requiresToken`），无 token 时探测失败 → offline（不报错，仅状态为 offline）。

## 8. 备注

- 探测间隔默认 10000ms（对齐需求「每 10 秒」），`pollIntervalMs` 可配（`min(1000)`）。
- 分支：Rock 仓库 `rock/connector-client`；文档改动在 Seagull 仓库（本仓库）。
- UI 规范：`workspace/rock/docs/rules/UI.md`（复用 `ui-primitives` + `--dsw-*` token，文案 i18n）。
