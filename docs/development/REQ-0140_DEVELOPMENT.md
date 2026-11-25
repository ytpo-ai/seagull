# Development: CONNECTOR_REQ-0140_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0140 Rock 外部工具服务状态周期探测 + 本地面板展示](../requirement/REQ-0140_ROCK_TOOL_SERVICE_PROBE.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_TOOL_SERVICE_STATUS_PLAN](../plan/ROCK_TOOL_SERVICE_STATUS_PLAN.md) |
| 开发日期 | 2026-11-25 |
| 状态 | 已完成（待宿主机手动 boot 验证周期探测 + 面板实时刷新） |

## 2. 实现摘要

`rock-tool-inventory` 的 `ToolStatus.running` 之前只靠专属助理 LLM 手动 `detect()` 探测（assistant detection only），无「每 N 秒自动直接探测服务在线状态」能力；`serviceHint` 也只是纯文案，没有机器可读的「怎么连、怎么探活」规格。

本次在 `rock-tool-inventory` 内新增**传输层 liveness 周期探测**：默认每 10s（`pollIntervalMs` 可配）对每个有常驻服务的工具做探测（codex=unix socket 连接、opencode/dsh=HTTP 可达），更新 `ToolStatus.running` + `lastCheckedAt`，并让本地面板（`ToolInventorySection`）实时显示在线/离线 + 检测时间；仅状态变化时持久化到 `.rock/tool-inventory.json`。

## 3. 代码改动点

### Rock（`workspace/rock`）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-tool-inventory/src/service-probe.ts`（新增） | `probeServiceLiveness(toolId, connection, timeoutMs, deps)`：按 toolId 分发传输层 liveness（codex=unix socket、opencode=http（service.json 发现 + Basic）、dsh=http（`ROCK_DSH_REMOTE_URL` 默认 3080 + token））；pi/claude-code 返回 false；可注入 socket/fetch/homeDir/env/文件读取代测试 |
| `packages/rock/rock-tool-inventory/src/service-status.ts`（新增） | `ServiceStatusPoller`：`setInterval` + `unref` + best-effort，`poll()` 探测全部工具并回调 `onResult`；probe/consumer 抛错均静默降级；`stop()` 清理 |
| `packages/rock/rock-tool-inventory/src/types.ts` | 新增 `ToolServiceStatus`（id/running/lastCheckedAt）+ `rock-tool-inventory/service-status` 事件声明 |
| `packages/rock/rock-tool-inventory/src/index.ts` | 新增 Config `pollIntervalMs`（默认 10000）/`serviceProbeTimeoutMs`（默认 2000）/`reportToolStatus`（默认 true）；构造挂 poller；`listTools()`/`detectState()` 叠加 service status；新增 `serviceStatuses()` Remote；`handleServiceStatus`（更新 live map + emit + 变化才持久化/上报） |
| `packages/rock/rock-tool-inventory/src/client/ToolInventorySection.tsx` | 新增 `serviceStatuses()` 注入 + 10s 轮询 `SERVICE_POLL_MS`；行渲染叠加 live `running`/`lastCheckedAt` 并展示「检测于 {time}」 |
| `packages/rock/rock-tool-inventory/src/client/locales.ts` | 新增 `status.checkedAt`（中英） |
| `packages/rock/rock-tool-inventory/src/client/rock-tool-inventory.module.css` | 新增 `.checkedAt` |
| `packages/rock/rock-tool-inventory/tests/`（新增 service-probe/service-status spec；改 index.spec） | service-probe 13 例、service-status 4 例；index.spec mock `service-probe` 保持连接配置用例无网络副作用 |

## 4. 验证结果

- [x] Rock 单元测试通过：`rock-tool-inventory` 68/68（含新增 19 例）
- [x] TypeCheck 通过：`tsc -b`（host + client 两个 face）0 错（先 `tsx scripts/generate-typert.ts` 再生 remote-client 声明）
- [ ] 宿主机手动 boot 验证（周期探测 + 面板实时刷新 + 上报见 REQ-0141）

## 5. 踩坑记录

- **`readFileSync` 与注入的 `readFile` 签名不统一**：`readFileSync(path)` 默认返回 `Buffer`，注入的 `deps.readFile` 是 `(path) => string`。混用导致 `tsc` 报「`string | NonSharedBuffer` 不能赋给 `string`」+「参数个数不符」。改为统一包装 `const read = deps.readFile ?? ((p) => readFileSync(p, 'utf8'))`，收敛为 `(path) => string`。
- **Typert remote-client 声明是构建产物**：新增 `@Remote serviceStatuses()` 后，client 侧 typecheck 报「missing serviceStatuses」；需先跑 `tsx scripts/generate-typert.ts` 再生声明再 typecheck（`lib/` 为 gitignore 产物，不进入提交）。
- **周期轮询必须对既有测试无网络副作用**：poller 在构造时立即 `poll()`，codex 走真实 socket、dsh 走真实 `fetch`（会打到本机 3080）。在 `index.spec.ts` 用 `vi.mock('../src/service-probe.ts')` 让 probe 恒返回 false，保持连接配置用例 hermetic。
