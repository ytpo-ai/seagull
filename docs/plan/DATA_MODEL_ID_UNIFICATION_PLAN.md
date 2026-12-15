# Plan: 数据模型独立 id 字段统一（接口对外暴露 id 而非 _id）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0299 |
| 所属 Feature | 跨模块（数据层规范；无独立 2 级功能文档，规范落入 `docs/rules/`） |
| 所属项目 | Seagull |
| Agent Name | lead（bot B0005 产品技术Leader） |
| Agent Session | —（本次会话未取到 session id，见 §9 备注） |
| 关联 Commit | `6a32fbc9 docs(plan): 新增 PLAN-0299 数据模型独立 id 字段统一计划` |
| 状态 | draft |
| 优先级 | high |
| 创建日期 | 2026-12-15 |

## 2. 背景

seagull 数据模型在 MongoDB 默认 `_id` 之外，**约定额外生成一个 `id`（UUID）字段**，目的是为后续从 MongoDB 平滑迁移到 PostgreSQL 等关系型数据库做准备（`id` 对应 PG 主键，`_id` 只是 MongoDB 内部键）。

但当前实现并不统一：

- 全量扫描 `app/backend` 下所有 Mongoose 模型（legacy shared / channel / agents 三个应用，ws / gateway / libs 未定义 Mongo 模型）后，发现 **23 个集合缺少独立的 `id` 字段**（详见 [排查结论](#8-缺-id-模型清单)）。
- 其中 18 个「完全无 `id`」，依赖自然键 / 复合键 / MongoDB `_id` 作为对外标识；5 个有「异名 UUID 主键」（`messageId` / `sessionId` / `eventId` / `subscriptionId`）。
- 接口与前端存在大量 `_id` 依赖：后端多处用 `doc._id.toString()` 作为对外 `id` 返回，前端类型定义与渲染直接消费 `_id`（`types/index.ts`、`services/*`、`Scheduler` / `PromptRegistry` / `ApiKeys` 等页面）。

**约束**：系统尚未正式发布，**不考虑旧数据迁移**；只要保证「新部署系统」数据正确即可。

## 3. 目标

1. 在 `docs/rules/` 新增「数据定义规范」文档，明确规定：定义数据模型时必须定义独立 `id`（UUID），接口对外只暴露 `id`、禁止暴露 `_id`。
2. 为 23 个缺失模型统一补齐 `id` 字段（schema 层 `default: uuidv4` 自动生成）。
3. 后端接口层（序列化 / 响应 DTO）统一使用 `id` 而非 `_id`。
4. 排查前端 `_id` 使用情况，分批替换为 `id`。
5. 不涉及旧数据迁移。

## 4. 执行步骤

1. [ ] 新增 `docs/rules/DATA_DEFINITION.md` 数据定义规范（含 id 字段约定 + 接口 id 化约定）。
2. [ ] 为 23 个缺失模型补齐 `id` 字段（schema + 必要的 service 生成兜底），跑通 typecheck / lint / 相关单测。
3. [ ] 后端接口层 `_id` → `id`：响应序列化统一，聚合/内部查询的 `_id` 保持不变。
4. [ ] 前端 `_id` → `id`：类型定义、服务层、页面渲染分批替换，跑通 lint / build。
5. [ ] 收尾：新部署数据验证（新注册数据各模型均有 `id`），更新 `docs/rules/INDEX.md` 规则索引。

## 5. 文件级实施指导

> development 在独立 session 执行、不带 plan 会话上下文，以下按 requirement 给出逐文件改动点。

### 5.1 REQ-0234（规范文档 + 补 id 字段）

**新增文件**：

| 文件 | 改动要点 | 验收点 |
|---|---|---|
| `docs/rules/DATA_DEFINITION.md` | 数据定义规范：① 每个 Mongoose 集合除 `_id` 外必须定义独立业务主键 `id`（`@Prop({ required: true, unique: true, default: () => uuidv4() })`）；② 接口（DTO / 响应）只对外暴露 `id`，禁止暴露 `_id`；③ `_id` 仅作 MongoDB 内部键用于内部查询/聚合；④ 迁移目标说明（`id` 对应 PG 主键）；⑤ 现有「异名 UUID 主键」（messageId/sessionId/eventId/subscriptionId）保留语义、新增 `id` 作规范主键 | 文档与本文 §3 口径一致，被 `docs/rules/INDEX.md` 索引 |

**补齐 id 字段的 23 个 schema（修改）**——统一模式：在类顶部加 `@Prop({ required: true, unique: true, default: () => uuidv4() }) id: string;`（`Project`/`SystemSetting` 等无 `id` 的模型），并 `import { v4 as uuidv4 } from 'uuid'`：

| 文件 | 集合 | 类型 |
|---|---|---|
| `app/backend/src/shared/schemas/project.schema.ts` | `projects` | A（完全无 id） |
| `app/backend/src/shared/schemas/system-setting.schema.ts` | `system_settings` | A |
| `app/backend/src/shared/schemas/system-message.schema.ts` | `system_messages` | B（已有 `messageId`） |
| `app/backend/src/shared/schemas/employee-onboarding.schema.ts` | `employee_onboarding` | A |
| `app/backend/src/shared/schemas/system-bootstrap.schema.ts` | `system_bootstrap` | A |
| `app/backend/src/shared/schemas/project-api-key.schema.ts` | `project_api_keys` | A |
| `app/backend/apps/channel/src/modules/inbound/schemas/channel-session.schema.ts` | `channel_sessions` | A |
| `app/backend/apps/channel/src/modules/inbound/schemas/channel-user-mapping.schema.ts` | `channel_user_mappings` | A |
| `app/backend/apps/channel/src/modules/channel/schemas/channel-config.schema.ts` | `channel_configs` | A |
| `app/backend/apps/channel/src/modules/channel/schemas/channel-delivery-log.schema.ts` | `channel_delivery_logs` | A |
| `app/backend/apps/agents/src/schemas/usage-daily-snapshot.schema.ts` | `agent_usage_daily_snapshots` | A |
| `app/backend/apps/agents/src/schemas/model-provider-whitelist.schema.ts` | `model_provider_whitelist` | A |
| `app/backend/apps/agents/src/schemas/inner-message.schema.ts` | `inner_messages` | B（已有 `messageId`） |
| `app/backend/apps/agents/src/schemas/inner-message-subscription.schema.ts` | `inner_message_subscriptions` | B（已有 `subscriptionId`） |
| `app/backend/apps/agents/src/schemas/prompt-template.schema.ts` | `prompt_templates` | A |
| `app/backend/apps/agents/src/schemas/prompt-template-audit.schema.ts` | `prompt_template_audits` | A |
| `app/backend/apps/agents/src/schemas/connector-client-tool-status.schema.ts` | `connector_client_tool_statuses` | A |
| `app/backend/apps/agents/src/schemas/connector-session.schema.ts` | `connector_sessions` | B（已有 `sessionId`） |
| `app/backend/apps/agents/src/schemas/provider.schema.ts` | `agent_providers` | A |
| `app/backend/apps/agents/src/schemas/agent-api-key.schema.ts` | `agent_api_keys` | A |
| `app/backend/apps/agents/src/schemas/seat-claim.schema.ts` | `seat_claims` | A |
| `app/backend/apps/agents/src/schemas/connector-event.schema.ts` | `connector_events` | B（已有 `eventId`） |
| `app/backend/apps/agents/src/schemas/connector-client.schema.ts` | `connector_clients` | A |

**关键契约**：
- `id` 字段统一为「schema 层 `default: () => uuidv4()` 自动生成」，无需每个 service 手动写 `id: uuidv4()`；但若某 service 已显式写 `id: uuidv4()`，保持显式优先（覆盖 default 也无害）。
- B 类 5 个模型「保留异名语义字段 + 新增 `id`」，**不改动** `messageId` / `sessionId` / `eventId` / `subscriptionId` 的既有唯一索引与协议语义，避免波及 connector 协议 / 幂等键。
- `system_bootstrap` / `system_settings` / `model_provider_whitelist` 为「单例/键值」集合，仍须有 `id`（一致性优先，且利于迁移到关系库）。

**注意**：`meeting.schema.ts` 内的 `MeetingMessage` / `MeetingParticipant`、`connector-client-tool-status.schema.ts` 的 `ConnectorClientToolRow`、`prompt-template.schema.ts` 的 `PromptTemplateSource` 等 `@Schema({ _id: false })` 的子文档**不在本次范围**（它们不是独立集合）。

### 5.2 REQ-0235（后端接口 `_id` → `id`）

范围限定：**API 响应 / DTO 序列化层**，把「以 `_id` 充当对外 id」改为「用 `id` 字段」。**MongoDB 内部查询 / 聚合**（`findOne({ _id })`、`updateOne({ _id })`、`$group: { _id: ... }`、`deleteOne({ _id })`）**保持不变**。

| 文件（修改） | 改动要点 |
|---|---|
| `app/backend/src/modules/projects/projects.service.ts` | `select({ _id: 1 })` 的 projectId 列表改 `select({ id: 1 })`；`id: project._id.toString()` / `id: apiKey._id.toString()` → `id: project.id` / `id: apiKey.id` |
| `app/backend/src/modules/api-keys/api-key.service.ts` | `id: apiKey._id.toString()` → `apiKey.id` |
| `app/backend/src/modules/providers/providers.service.ts`（agents） | `saved._id.toString()` → `saved.id` |
| `app/backend/apps/channel/src/modules/channel/channel-config.service.ts` | `id: config._id.toString()` → `config.id` |
| `app/backend/apps/channel/src/modules/inbound/channel-user-mapping.service.ts` | `id: doc._id.toString()` → `doc.id` |
| `app/backend/apps/channel/src/modules/inbound/channel-session.service.ts` | 查 `{ _id: id }` 处：对外入参为业务 id 的场景，改 `{ id }`（保持 `{ _id }` 仅限 ObjectId 内部路径） |
| `app/backend/apps/agents/src/modules/agent-api-keys/agent-api-key.service.ts` | `keyId: doc._id.toString()` → `doc.id`（`AgentApiKey` 补 `id` 后） |
| `app/backend/apps/agents/src/modules/skills/skill.service.ts` / `tool-registry.service.ts` / `llm-log.service.ts` | `id: String(x.id || x._id)` 归一化处，改为直接 `x.id`（`_id` 兜底可保留到全量切换完成前） |

**全局核查方法**（development 自查）：`grep -rn "\._id\.toString()\|_id: .*_id\|select({ _id: 1" app/backend/src app/backend/apps --include='*.ts'`，逐处判断是否「对外序列化」；对外的一律改 `id`，内部查询/聚合保留。

### 5.3 REQ-0236（前端 `_id` → `id`）

| 文件（修改） | 改动要点 |
|---|---|
| `app/frontend/src/types/index.ts` | 移除 `_id?: string` 与「MongoDB _id」注释；`id` 作为唯一标识 |
| `app/frontend/src/services/*.ts`（employeeService / promptRegistryService / apiKeyService / meetingService / schedulerService / providerService / agentService） | 类型中的 `_id: string` 字段删除；`String(raw._id ?? raw.id)` → `String(raw.id)`；`id \|\| _id` 兜底 → `id` |
| `app/frontend/src/pages/Scheduler.tsx` | `item._id` / `created._id` / `updated._id` / `scheduleDetail._id` → `item.id` 等（约 15 处） |
| `app/frontend/src/pages/PromptRegistry.tsx` / `PromptRegistryDetail.tsx` | `item._id` / `created._id` / `template?._id` → `id` |
| `app/frontend/src/pages/ApiKeys.tsx` | `item._id` → `item.id` |
| `app/frontend/src/pages/Skills.tsx` / `Agents.tsx` / `WorkQueue.tsx` | `id \|\| _id` / `parsed?._id` → `id` |
| `app/frontend/src/components/agents/*`（EditAgentModal / CreateAgentModal / agent-json / agent-detail） | `id \|\| _id` → `id`；`agent-json.ts` 的 `'_id'` 黑名单字段移除 |

**全局核查方法**：`grep -rn "_id" app/frontend/src`，逐处判断，消费后端响应的字段统一改 `id`；注意 `Layout.tsx` 里的 `assistant_binding_skip_user_id` 是本地 localStorage key，**非数据字段，保留**。

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0234 | 数据定义规范文档（docs/rules）+ 补齐 23 个模型缺失的 `id` 字段 | [链接](../requirement/REQ-0234_DATA_DEFINITION_RULE_AND_ID_BACKFILL.md) | draft |
| REQ-0235 | 后端接口层 `_id` → `id`（序列化/响应统一，内部查询聚合保留） | [链接](../requirement/REQ-0235_BACKEND_API_ID_UNIFY.md) | draft |
| REQ-0236 | 前端 `_id` → `id`（类型/服务/页面渲染替换） | [链接](../requirement/REQ-0236_FRONTEND_ID_UNIFY.md) | draft |

## 7. 关键影响点

- **后端**：3 个应用（shared / channel / agents）共 23 个 schema + 约 10 个 service 序列化点。
- **前端**：`types/index.ts` + 多个 `services/*` + 6 个页面 / 若干组件。
- **数据库**：23 个集合新增 `id` 字段（无新集合、无删除字段）；旧数据无 `id` 但本 plan 明确不做旧数据迁移。
- **API**：对外响应不再出现 `_id`；`id` 语义统一为 UUID 业务主键。
- **文档**：新增 `docs/rules/DATA_DEFINITION.md`，更新 `docs/rules/INDEX.md` 规则索引。

## 8. 缺 id 模型清单（排查结论）

- **A 类（18 个，完全无 id）**：Project、SystemSetting、EmployeeOnboarding、SystemBootstrap、ProjectApiKey、ChannelSession、ChannelUserMapping、ChannelConfig、ChannelDeliveryLog、UsageDailySnapshot、ModelProviderWhitelist、PromptTemplate、PromptTemplateAudit、ConnectorClientToolStatus、Provider、AgentApiKey、SeatClaim、ConnectorClient。
- **B 类（5 个，有异名 UUID 主键）**：SystemMessage(`messageId`)、InnerMessage(`messageId`)、InnerMessageSubscription(`subscriptionId`)、ConnectorSession(`sessionId`)、ConnectorEvent(`eventId`)。

## 9. 备注

- **编号脱节说明**：本次 `builtin.work.number.reserve` 返回 `PLAN-0006` / `REQ-0008~0010`，与 `docs/*/_INDEX.md`（`PLAN-0298` / `REQ-0233`）严重脱节且会撞号；按 `GIT_WORKFLOW.MD` §1.2「返回编号小于 `_INDEX.md` 下一个可用编号」处理，改用 `_INDEX.md` max+1 文件登记：`PLAN-0299`、`REQ-0234~0236`。建议后续单独修复 number.reserve 计数器的 `init` 回填逻辑（当前实现未按「当前可用值回填/追赶」生效）。
- **Agent Session**：本次会话未取到 session id（`agent-session-recording` skill 未在本会话提供），按规则不臆造，记为 `—`。
- 本 plan 只覆盖「独立 `id` 字段 + 接口 id 化」，不改变现有各模型的外键引用语义（如 `agentId` / `projectId` / `employeeId` 等仍按其语义引用对应模型的 `id`）。
