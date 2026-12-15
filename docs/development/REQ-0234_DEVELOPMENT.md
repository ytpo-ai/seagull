# Development: REQ-0234_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0234_DEVELOPMENT |
| 关联 Requirement | [REQ-0234](../requirement/REQ-0234_DATA_DEFINITION_RULE_AND_ID_BACKFILL.md) |
| 所属 Feature | 跨模块（数据层规范） |
| 所属 Plan | [数据模型独立 id 字段统一](../plan/DATA_MODEL_ID_UNIFICATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | lead（bot B0005 产品技术Leader） |
| Agent Session | — |
| 开发日期 | 2026-12-15 |
| 状态 | 已完成 |

## 2. Commit 记录

| Commit | 说明 |
|--------|------|
| `1c1af342` | feat(db): 数据模型统一独立 id 字段（_id → id 全链路切换） |
| `06a91366` | fix(db): 异名主键语义字段与 id 同值（去双 UUID 冗余） |

## 3. 实现摘要

新增 `docs/rules/DATA_DEFINITION.md` 数据定义规范（强制每个顶层集合定义独立 `id` UUID、接口只用 `id` 不用 `_id`、`_id` 仅内部使用），并在 `docs/rules/INDEX.md` 登记规则索引。

为 23 个缺失 `id` 字段的 Mongoose 顶层模型补齐 `id`（`@Prop({ required: true, unique: true, default: () => uuidv4() })`）：18 个 A 类（完全无 id）+ 5 个 B 类（异名 UUID 主键，保留语义字段、新增规范主键）。schema 层 `default` 自动生成，创建无需手动写入。

## 4. 代码改动点

### 后端（shared 6 + channel 4 + agents 13 schema）

| 文件 | 改动说明 |
|------|----------|
| `app/backend/src/shared/schemas/{project,system-setting,system-message,employee-onboarding,system-bootstrap,project-api-key}.schema.ts` | 新增 `id` 字段（B 类 system-message 保留 messageId） |
| `app/backend/apps/channel/src/modules/**/schemas/{channel-session,channel-user-mapping,channel-config,channel-delivery-log}.schema.ts` | 新增 `id` 字段 |
| `app/backend/apps/agents/src/schemas/{usage-daily-snapshot,model-provider-whitelist,inner-message,inner-message-subscription,prompt-template,prompt-template-audit,connector-client-tool-status,connector-session,provider,agent-api-key,seat-claim,connector-event,connector-client}.schema.ts` | 新增 `id` 字段（B 类保留 messageId/subscriptionId/sessionId/eventId） |

### 文档

| 文件 | 改动说明 |
|------|----------|
| `docs/rules/DATA_DEFINITION.md` | 新增数据定义规范 |
| `docs/rules/INDEX.md` | 规则索引表新增 DATA_DEFINITION 条目 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 23 个集合新增 `id`（UUID, unique, default uuidv4） | 无新集合、无删除字段；旧数据无 id，本 plan 明确不做旧数据迁移 |

## 5. 验证结果

- [x] TypeCheck 通过（`pnpm run build:all` 五应用全部编译通过）
- [x] Lint 通过（变更文件 eslint 无报错）
- [ ] 功能验证（未启动 DB 做端到端验证，新部署数据将由 schema default 自动生成 id）

## 6. 踩坑记录

- `@Schema({ _id: false })` 子文档（MeetingMessage / ConnectorClientToolRow / PromptTemplateSource 等）非独立集合，不在本次范围，避免误加。
- B 类 5 个模型的异名 UUID 主键（messageId/sessionId/eventId/subscriptionId）具有协议/幂等语义，仅新增 `id`、不改名，避免波及 connector 协议。
- **语义字段与 `id` 同值**：SystemMessage/InnerMessage/InnerMessageSubscription/ConnectorSession 这 4 个模型用 `pre('validate')` 回填 `id = 语义字段`（同一 UUID 写两个字段），避免「两个独立 UUID」的冗余；ConnectorEvent 的 `eventId` 是客户端幂等键，`id` 与之分离、不同值。

## 7. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
