# Development: REQ-0235_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0235_DEVELOPMENT |
| 关联 Requirement | [REQ-0235](../requirement/REQ-0235_BACKEND_API_ID_UNIFY.md) |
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

## 3. 实现摘要

后端 API 响应序列化统一返回业务 `id`（UUID）而非 `_id.toString()`，并把客户端入参的查找从 ObjectId（`findById` / `{ _id }`）切换为 UUID（`findOne({ id })` / `{ id }`）。内部查询 / 聚合 / 内部更新（`$group: { _id }`、`{ _id: doc._id }`、权限 ObjectId 列表）保持不变。

## 4. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/src/modules/projects/projects.service.ts` | `toProjectResponse`/`toApiKeyResponse` 返回 `id`（UUID）；9 处 `findById(projectId)`→`findOne({ id: projectId })`；`findByIdAndUpdate/Delete`→`findOneAndUpdate/Delete({ id })`；`_id: { $ne }`→`id: { $ne }`；`revokeApiKey`/`reserveNumber` 用 `{ id }` |
| `app/backend/src/modules/api-keys/api-key.service.ts` | `ApiKeyResponse` 删除 `_id` 字段与 `toResponse` 中 `_id` |
| `app/backend/apps/gateway/src/gateway-auth.guard.ts` | project key 上下文 `keyId`/`employeeId` 用 `apiKey.id`（UUID） |
| `app/backend/apps/agents/src/modules/providers/providers.service.ts` | `findById`→`findOne({ id })`；`saved._id.toString()`→`saved.id` |
| `app/backend/apps/agents/src/modules/agent-api-keys/agent-api-key.service.ts` | `keyId` 用 `doc.id`；`findById(keyId)`→`findOne({ id: keyId })` |
| `app/backend/apps/agents/src/modules/prompt-registry/prompt-registry-admin.service.ts` | PromptTemplate `findById`→`findOne({ id })` |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` | Provider `findById`→`findOne({ id })` |
| `app/backend/apps/agents/src/modules/models/model-management.service.ts` | Provider `findById`→`findOne({ id })` |
| `app/backend/apps/channel/src/modules/channel/channel-config.service.ts` | `findOne({_id})`/`findOneAndDelete/Update({_id})`→`{ id }`；`id`/`configId` 用 `config.id` |
| `app/backend/apps/channel/src/modules/inbound/channel-user-mapping.service.ts` | `findOneAndDelete({_id})`→`{ id }`；`id` 用 `doc.id` |

## 5. 验证结果

- [x] TypeCheck 通过（`pnpm run build:all`）
- [x] Lint 通过
- [ ] 功能验证（未启动 DB 做端到端验证）

## 6. 踩坑记录

- `projects.service.ts` 的 `getAccessibleProjectIds` 返回 ObjectId 列表用于 `find({ _id: { $in } })` 权限过滤，属内部逻辑，**保持 `_id` 不动**（plan §5.2 初稿建议改动，已纠正为不改）。
- ChannelSession 的 `updateAgentSessionId({ _id: id })` 走跨服务 ObjectId 链路、非客户端接口，保持不动。

## 7. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
