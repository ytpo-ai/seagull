# Development: REQ-0013_AGENT_CONNECTOR_SPI（Connector SPI + registry + internal）

> 关联 Plan：`docs/plan/SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN.md` · Requirement：`docs/requirement/REQ-0013_AGENT_CONNECTOR_SPI.md`
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0013_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 结论

落地传输无关的 `AgentConnector` SPI + 注册表 + `internal` 内建 connector（D-002），让内建 runtime 与外部 agent 工具走同一套接入协议：

- `AgentConnector` 接口 + `CreateSessionInput/SessionInfo/RoleContext` 等类型定义齐全。
- `ConnectorRegistry` 启动期注册 `internal` connector，重复 id / 未注册 id 均 fail-fast。
- 4 级职级映射助手 `resolveRoleTier`（roleCode → `core_kernel/manager/executor/intern`，D-007）。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| tier 类型单源 | 复用 M1 `memory-guardrail.service.ts` 的 `RoleTier`（`import type`，零运行时耦合），避免第三套职级词 |
| internal 首版范围 | 聚焦「接口形态 + 会话创建/上下文拉取」；`startExecution/subscribeEvents` 留待后续适配现有 runtime 调用点 |
| contextLayers（D-016） | 优先级 = 启动配置 → 场景默认 → 全局默认；`resolveContextLayers` 落地为纯函数 |
| 职级映射 | `executive-lead`/`human-resources-manager`→`core_kernel`；`product-manager`/`technical-architect`→`manager`；其余→`executor`；`intern` 由调用方显式传入（D-008） |

## 3. 实现改动

- `modules/connectors/contracts/agent-connector.interface.ts`：`AgentConnector` / `ConnectorTransport` / `CreateSessionInput` / `SessionInfo` / `RoleContext` / `ExecutionInput` / `ConnectorEvent`。
- `modules/connectors/contracts/role-tier.resolver.ts`：`resolveRoleTier` + `resolveContextLayers`。
- `modules/connectors/connector-registry.service.ts`：`register/get/has/list`，构造时注册 `internal`。
- `modules/connectors/internal/internal.connector.ts`：`transport='in-process'`，进程内查 agent/role、解析 tier + contextLayers、`createSession/getContext/completeSession`。
- `modules/connectors/connectors.module.ts`；注册进 `app.module.ts`。

## 4. 验证结果

- 3 个 spec（`role-tier.resolver` / `connector-registry` / `internal.connector`）10 用例通过：职级映射、contextLayers 解析、registry fail-fast、internal 会话创建/上下文/结束。
- `build:agents` 编译通过、ESLint 通过。

## 5. 遗留 / 待确认

- `internal` connector 的 `startExecution/subscribeEvents`（完整 runtime 执行链路适配）后续补，当前不强替换现有 runtime 调用点。
- HTTP connector 端点（`POST /connectors/sessions` / `GET /context`）属 M3，本需求只落接口契约。
- 完整 role-tier 迁移（旧 3 级 `role-tier.ts` → 4 级）仍按 roadmap §7 单独排期。
