# Requirement: REQ-0131_PROVIDER_LIST_PAGING

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0131 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_PROVIDER_UI_COMPLIANCE_PLAN](../plan/MODEL_CHANNEL_PROVIDER_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-24 |
| 最后更新 | 2026-11-24 |

## 2. 需求描述

### 2.1 背景

渠道列表 `GET /api/providers` 当前返回全量、无分页/搜索/排序参数（`providers.service.list()` 仅 `find().select('-apiKeyCiphertext').sort({createdAt:-1})`）。前端列表无名称搜索、无排序、无分页，违反 UI 规范 §5.5.19/20 与 §1。

### 2.2 目标

渠道列表支持服务端搜索 / 状态筛选 / 排序 / 分页，前端接入（对齐 `pages/Skills.tsx` 全栈范式）。

### 2.3 验收条件

- [ ] 后端 `GET /api/providers` 支持 `search/status/sort/order/page/pageSize` 查询参数
- [ ] 有分页/搜索/状态筛选参数时返回 `{ items, total, page, pageSize, totalPages }`；无参数时仍返回数组（兼容 `useAgentDetail`）
- [ ] 搜索匹配 `name` / `baseUrl`（转义正则、忽略大小写）；状态筛选 `active/disabled`
- [ ] 排序字段限定 `name/status/createdAt/updatedAt`，默认 `createdAt desc`；`pageSize` 上限 100
- [ ] 前端 `providerService.listPaged()` 返回 `ProviderPagedResponse`，`list()` 保持数组
- [ ] 前端列表渲染搜索框 + 状态筛选 + 排序 + 分页控件，数据走服务端

## 3. 技术方案摘要

- 后端 `providers.controller.ts`：`list()` 增加 `@Query` 参数，`shouldUsePaged` 判断后分流（paged → `listPaged`，否则 → `list`）
- 后端 `providers.service.ts`：新增 `listPaged()`（`find+countDocuments` 并行、`skip/limit`）、`buildListQuery()`（search/status）、`buildListSort()`、`escapeRegex()`
- 前端 `providerService.ts`：新增 `listPaged()` + `ProviderPagedResponse` 类型

### 影响范围

- **后端**：`apps/agents/src/modules/providers/providers.controller.ts`、`providers.service.ts`
- **前端**：`services/providerService.ts`、`pages/Providers.tsx`
- **数据库**：无
- **API**：`GET /api/providers` 增加查询参数（向后兼容）

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0131_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 协议数/模型数为派生字段，不提供服务端排序
- `listActive()`（`/providers/active`）不受影响，保持数组返回
