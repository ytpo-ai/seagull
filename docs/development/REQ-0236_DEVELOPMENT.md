# Development: REQ-0236_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0236_DEVELOPMENT |
| 关联 Requirement | [REQ-0236](../requirement/REQ-0236_FRONTEND_ID_UNIFY.md) |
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

前端移除所有「消费后端数据」的 `_id` 依赖：类型定义删除 `_id`、服务层归一化由 `raw._id ?? raw.id` 改为 `raw.id`、页面与组件渲染 `item._id` / `id || _id` 兜底统一改为 `id`。仅保留 `Layout.tsx` 的 localStorage key `assistant_binding_skip_user_id`（非数据字段）。

## 4. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/types/index.ts` | Provider 删除 `_id?: string` 与「MongoDB _id」注释 |
| `app/frontend/src/services/{employeeService,apiKeyService,meetingService,agentService,promptRegistryService,schedulerService,providerService}.ts` | 删 `_id` 类型字段；`raw._id ?? raw.id`→`raw.id`；`id \|\| _id`→`id` |
| `app/frontend/src/pages/{Scheduler,PromptRegistry,PromptRegistryDetail,ApiKeys,Skills,Agents,WorkQueue}.tsx` | `item._id`/`created._id`/`updated._id`/`parsed?._id`→`.id`；`id \|\| _id`→`id` |
| `app/frontend/src/pages/meetings/{types.ts,components/MeetingListSidebar.tsx}` | 统计 `_id`→`id` |
| `app/frontend/src/components/{PromptTemplateRefPicker,agents/CreateAgentModal,agents/EditAgentModal,agents/agent-json,agent-detail/hooks/useAgentDetail,agent-detail/SessionTab,agent-detail/utils}.tsx/.ts` | `id \|\| _id`→`id`；`agent-json.ts` 删 `'_id'` 黑名单 |

## 5. 验证结果

- [x] 前端 `pnpm run build`（tsc + vite）通过
- [x] `grep -rn "_id" app/frontend/src` 仅剩 `assistant_binding_skip_user_id` 一处（localStorage key）

## 6. 踩坑记录

- `Layout.tsx` 的 `assistant_binding_skip_user_id` 是本地存储 key，非后端数据字段，勿误删。
- `agent-json.ts` 的 `'_id'` 是 Bot JSON 导入导出时的字段黑名单，随 id 化一并移除。

## 7. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
