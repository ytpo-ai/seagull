# Requirement: REQ-0140 Rock 外部工具服务状态周期探测 + 本地面板展示

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0140 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_TOOL_SERVICE_STATUS_PLAN](../plan/ROCK_TOOL_SERVICE_STATUS_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 创建日期 | 2026-11-25 |
| 最后更新 | 2026-11-25 |

## 2. 需求描述

### 2.1 背景

Rock 委派任务给外部 agent 工具（codex/opencode/dsh）时连接其常驻 daemon/server。`rock-tool-inventory` 的 `ToolStatus.running` 目前只靠专属助理 LLM 手动 `detect()` 探测（assistant detection only），无「每 N 秒自动直接探测服务在线状态」能力。工具服务掉线后 Rock 侧无感知。

### 2.2 目标

1. Rock 端周期（默认 10s，`pollIntervalMs` 可配）对每个有常驻服务的工具做**传输层 liveness** 探测（unix socket 连接 / HTTP 可达）。
2. 探测结果更新 `ToolStatus.running` + `lastCheckedAt`，并在本地面板（`ToolInventorySection`）实时可见（online/offline + 最近检测时间）。

### 2.3 验收条件

- [ ] `rock-tool-inventory` 新增 `service-probe.ts`：`probeServiceLiveness(toolId, connection, timeoutMs)`，按 toolId 分发传输层探测（codex=unix socket、opencode=http+Basic、dsh=http+token），pi/claude-code 返回 false。
- [ ] 新增 `service-status.ts`：`ServiceStatusPoller`（`setInterval` + `unref` + best-effort，间隔 `pollIntervalMs` 默认 10000，短超时默认 2000ms，卸载清理）。
- [ ] 控制器启动即挂 poller，每轮合并结果进 `detectState().statuses`（`running`/`lastCheckedAt`/`detectedBy`），发射 `rock-tool-inventory/service-status` 事件。
- [ ] 仅状态**变化**时持久化到 `.rock/tool-inventory.json`（避免 10s 一次全量写）。
- [ ] UI：`ToolInventorySection` 增加低频率轮询（如 10s）拉取 `detectState()` 刷新 running/lastCheckedAt；文案 i18n，样式复用 `--dsw-*` token。
- [ ] 单测：service-probe（mock socket/fetch）、poller（interval/stop/失败降级）、index（合并/持久化变化触发）。

## 3. 技术方案摘要

- **Rock 端**：`rock-tool-inventory` 扩展（`types.ts` / 新增 `service-probe.ts` / 新增 `service-status.ts` / `index.ts` / `client/ToolInventorySection.tsx` / `client/locales.ts` / CSS）。
- 探测是**传输层 liveness**，非业务级健康检查；socket/HTTP 连接失败即视为 offline，静默降级，下一轮重试。

### 影响范围

- **Rock**：`packages/rock/rock-tool-inventory`（含 tests）。
- **Seagull 后端 / 数据库 / API**：无（本需求仅 Rock 本地；上报见 REQ-0141）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0140_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |

## 5. 备注

- 探测间隔默认 10000ms（对齐「每 10 秒」），`pollIntervalMs` 可配（`min(1000)`）。
- pi/claude-code 无常驻服务，不参与「在线」判定（`running` 不置 true）。
