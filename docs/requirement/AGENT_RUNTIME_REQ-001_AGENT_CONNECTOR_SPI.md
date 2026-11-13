# Requirement: AGENT_RUNTIME_REQ-001_AGENT_CONNECTOR_SPI

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | AGENT_RUNTIME_REQ-001 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（运行时） |
| 所属 Plan | [SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN](../plan/SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | done |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

内建 runtime 与外部 agent 工具应走**同一套 `AgentConnector` 接口**（D-002：内建 runtime 保留但降级为「内建 connector」）。当前 `opencode` 模块硬编码（adapter + execution service），没有统一抽象。本需求落地传输无关的 Connector SPI + 注册表 + `internal` 内建实现，作为接入协议的「心智统一」基座。

### 2.2 目标

1. 定义 `AgentConnector` 接口（传输无关）：`id` / `transport`（`http` | `in-process`）/ `createSession` / `getContext` / `completeSession`（`startExecution`/`subscribeEvents` 可选），及 `CreateSessionInput` / `SessionInfo` / `RoleContext` 等类型。
2. 落地 `connector-registry`：注册 connector、按 id 解析、重复 id 校验、启动期 fail-fast。
3. 落地 `internal` connector：`transport='in-process'`，进程内适配现有 runtime 执行链路（D-002），作为参考实现。
4. 对外 HTTP connector（`opencode` 等）本需求只落接口契约，具体 REST 端点（`/connectors/sessions`）留 M3。

### 2.3 验收条件

- [ ] `AgentConnector` 接口与数据结构（`CreateSessionInput`/`SessionInfo`/`RoleContext`）定义齐全，含 `tier`（4 级 `RoleTier`）与 `scenario`。
- [ ] registry 可注册多个 connector，按 id 解析正确；重复 id / 未注册 id 报错。
- [ ] `internal` connector 实现 `AgentConnector`，可进程内创建会话并返回 `SessionInfo`（含 contextLayers 解析）。
- [ ] `roleId→roleCode→4 级 tier` 映射助手可用（复用 M1 的 `RoleTier`，按 D-007）。
- [ ] 相关单测通过；`AGENT_RUNTIME.md` 追溯表已登记；roadmap §5 M2 状态更新。

## 3. 技术方案摘要

- **接口**：`apps/agents/src/modules/connectors/contracts/agent-connector.interface.ts`，参照 `AGENT_CONNECTOR_PROTOCOL.MD` §3。
- **类型**：`ConnectorTransport = 'http' | 'in-process'`；`RoleContext.tier` 复用 `memory-guardrail.service.ts` 的 `RoleTier`（`core_kernel | manager | executor | intern`）。
- **registry**：`modules/connectors/connector-registry.service.ts`（`Map<string, AgentConnector>` + 注册/解析/启动期校验）。
- **internal connector**：`modules/connectors/internal/internal.connector.ts`，`transport='in-process'`，`createSession` 复用现有 runtime 会话创建；`startExecution` 进程内调用 runtime 执行链路（D-002 降级）。
- **tier 映射**：`modules/connectors/role-tier.resolver.ts`，`resolveRoleTier(roleCode)` 按 D-007 映射 4 级（`executive-lead`/`human-resources-manager` → `core_kernel`；`product-manager`/`technical-architect` → `manager`；其余 → `executor`；临时拉起 → `intern`）。

### 影响范围

- **后端**：`apps/agents/src/modules/connectors/`（contracts + registry + internal + resolver + module）。
- **前端**：无。
- **数据库**：无新增（复用现有 runtime 会话/agent 数据）。
- **API**：本需求不新增对外端点（HTTP connector 端点留 M3）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/AGENT_RUNTIME_REQ-001_DEVELOPMENT.md) | 已落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **风险**：职级映射（D-032）——`agent.schema` 仍是旧 3 级，本需求不迁移 `role-tier.ts`，仅新增 4 级映射助手；完整迁移单独排期（roadmap §7）。
- **边界**：`internal` connector 首版聚焦「接口形态 + 进程内会话创建」；完整 runtime 执行链路适配（`startExecution`/`subscribeEvents`）作为参考实现落地，不强行替换现有 runtime 调用点。
- **依赖**：复用 M1 `RoleTier`（`memory-guardrail.service.ts`）；为 REQ-005（Proxy 内建路径复用）与 M3（HTTP connector 端点）提供基座。
