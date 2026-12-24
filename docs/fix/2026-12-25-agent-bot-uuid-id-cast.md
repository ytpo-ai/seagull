# Fix: UUID 公开 id 的 bot 部署/中继 500（findAgent 未保护 _id ObjectId 转换）

## 1. 基本信息

- 标题：deploy-skills 等 Rock 中继端点对 UUID 公开 id 的 bot 返回 500（Cast to ObjectId failed）
- 日期：2026-12-25
- 负责人：lead
- 关联 Plan：[PLAN-0299 数据模型独立 id 字段统一](../plan/DATA_MODEL_ID_UNIFICATION_PLAN.md)
- 关联 Requirement：无（PLAN-0299 数据模型 id 统一迁移的回归修复）
- 所属 Feature：[CONNECTOR](../feature/CONNECTOR.md)
- 所属项目：Seagull
- 内部编号：`2026-12-25-agent-bot-uuid-id-cast`（文件名即标识）
- Agent Name：dsh
- Agent Session：session-7a9ffc39-30ce-44e6-a730-bb9d6cf859a2
- 是否落盘（用户确认）：是

## 2. 问题现象

- 用户侧表现：Rock 部署 bot B0005（产品技术Leader.dev · dsh），提示条显示「部署失败」，错误 `failed to resolve bot deploy skills: deploy-skills request failed with HTTP 500`；部署会话未创建。
- 触发条件：被部署 bot 的公开 `id` 为 UUID（非 24 位 ObjectId 形态），如 B0005 的 `8e34ebac-baf8-407c-a556-ab773429c53b`。
- 影响范围：所有公开 id 为 UUID 的 bot 的部署清单（`GET /v1/bots/:id/deploy-skills`）、按 slug 取 skill（`GET /v1/bots/:id/skills/:slug`），以及全部 `*ForBot` 中继聊天端点（`chat/completions` / `responses` / `messages`）。
- 严重程度：高

## 3. 根因分析

- 直接原因：`GET /v1/bots/:agentBotId/deploy-skills` 返回 500，响应体为 `Cast to ObjectId failed for value "8e34ebac-baf8-407c-a556-ab773429c53b" (type string) at path "_id" for model "Agent"`。
- 深层原因：`llm-proxy.service.ts` 的 `findAgent()` 无条件执行 `findOne({ $or: [{ _id: x }, { id: x }] })`，把 UUID 塞进 `_id` 条件，Mongoose 尝试把非 ObjectId 字符串转成 ObjectId 时抛 CastError。这是 PLAN-0299「数据模型独立 id 字段统一」迁移后的回归：`seat-claim.service.ts` 的 `resolveAgentIdByIdentifier` 等已用 `isValidObjectId` 保护，但 `llm-proxy` / `connector-session` / `internal.connector` 三处 `findAgent` 是复制的旧查询、未带保护。
- 相关模块/文件：
  - `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts`（`findAgent`：deploy-skills / getSkillForBot / 全部 `*ForBot` 路径）
  - `app/backend/apps/agents/src/modules/connectors/connector-session.service.ts`（`findAgent`）
  - `app/backend/apps/agents/src/modules/connectors/internal/internal.connector.ts`（`findAgent`）

## 4. 修复动作

- 修复方案：按 `seat-claim.service.ts` / `agent.service.ts` / `connectors-internal.controller.ts` 等既有模式，给 `findAgent` 加 `isValidObjectId` 保护。
- 代码改动点：三处 `findAgent` 的查询由固定 `$or` 改为条件式：`isValidObjectId(normalized) ? { $or: [{ _id }, { id }] } : { id }`。
- 兼容性处理：ObjectId 形态 id 仍走 `$or` 双条件（旧 bot 兼容，如 B0008 的 `6b27c552…`）；UUID 只按 `id` 精确匹配，不再触碰 `_id`。

## 5. 验证结果

- 验证步骤：
  1. `nest build agents` 编译通过。
  2. 重载 agents 服务（端口 3002），用 connector key 复现 `GET /v1/bots/8e34ebac-baf8-407c-a556-ab773429c53b/deploy-skills` → 返回 200，含 4 个 skill（`seagull-bot-rd-worker` / `agent-session-recording` / `seagull-bot-token-install` / `bot-b0005`）。
  3. 单测：`llm-proxy` / `connector-session` / `internal.connector` / `seat-claim` 四套共 62 通过；新增 2 个回归用例（UUID → `{ id }`、ObjectId 形态 → `$or`）后 30 通过。
- 验证结论：通过
- 测试与检查：`npx jest`（上述四套 spec）+ 手工 curl 复验。

## 6. 风险与后续

- 已知风险：无（沿用仓库既有 `isValidObjectId` 模式，与 `seat-claim` / `agent.service` 行为一致）。
- 后续优化：逐步收敛剩余的 `$or: [{ _id }, { id }]` 过渡查询为 `id`-only；把 `findAgent` 类「按标识解析 agent」的 helper 纳入 code review 检查，避免再次复制未保护的版本。
- 是否需要补充功能文档/API文档：否（数据查询层修复，接口契约不变）。
