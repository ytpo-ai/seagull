# Development: REQ-0131_PROVIDER_LIST_PAGING

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0131](../requirement/REQ-0131_PROVIDER_LIST_PAGING.md) |
| 所属 Feature | [Agent BOT Management](../feature/AGENT_BOT.md) |
| 所属 Plan | [MODEL_CHANNEL_PROVIDER_UI_COMPLIANCE_PLAN](../plan/MODEL_CHANNEL_PROVIDER_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-11-24 |
| 状态 | 已完成 |

## 2. 实现摘要

渠道列表支持服务端搜索 / 状态筛选 / 排序 / 分页（对齐 `Skills.tsx` 全栈范式）：

- 后端 `GET /api/providers` 增加 `search/status/sort/order/page/pageSize` 查询参数；带分页/搜索/筛选参数时返回 `{ items, total, page, pageSize, totalPages }`，无参数仍返回数组（兼容 `useAgentDetail`）。
- 搜索匹配 `name`/`baseUrl`（转义正则、忽略大小写）；状态筛选 `active/disabled`；排序字段白名单 `name/status/createdAt/updatedAt`（默认 `createdAt desc`）；`pageSize` 上限 100。
- 前端 `providerService.listPaged()` + `ProviderPagedResponse`，保留 `list()` 数组返回兼容；列表渲染搜索框 + 状态筛选 + 排序 + 分页控件。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/modules/providers/providers.controller.ts` | `list()` 增加 `@Query` 参数，`shouldUsePaged` 分流 |
| `apps/agents/src/modules/providers/providers.service.ts` | 新增 `listPaged()` / `buildListQuery()` / `buildListSort()` / `escapeRegex()` |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `services/providerService.ts` | 新增 `listPaged()` + `ProviderPagedResponse` / `ProviderListFilters` |
| `pages/Providers.tsx` | 工具条接入搜索/筛选/排序/分页；`useQuery` 走 `listPaged` + `keepPreviousData` |

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 后端 `nest build agents` 通过
- [x] 前端 `tsc --noEmit` 通过
- [x] 前端 `vite build` 通过

## 5. 踩坑记录

- **向后兼容关键点**：`useAgentDetail.ts` 复用 `providerService.list()` 并 `.find()` 期望数组，故后端必须保留「无参数返回数组」路径，前端 `list()` 不动，新增独立 `listPaged()`。
- **派生字段不可服务端排序**：协议数/模型数为派生字段，排序白名单排除，仅支持 `name/status/createdAt/updatedAt`。
- **搜索转义**：`escapeRegex` 避免搜索串中的正则特殊字符注入。
- **统计卡片与分页冲突**：`渠道总数/活跃渠道/已接入模型` 需全量数据，单独用 `useQuery('providers', list)` 计算（与 `useAgentDetail` 共享缓存），不依赖分页结果。

## 6. 关联 Fix

无。
