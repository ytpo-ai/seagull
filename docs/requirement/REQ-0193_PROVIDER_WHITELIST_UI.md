# Requirement: REQ-0193 模型管理页外部白名单 UI

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0193 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_ID_WHITELIST_PLAN](../plan/MODEL_CHANNEL_ID_WHITELIST_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-bd149c94-ad6e-47b7-a5bd-a67a10f7f96a |
| 状态 | draft |
| 创建日期 | 2026-11-30 |
| 最后更新 | 2026-11-30 |

## 2. 需求描述

### 2.1 背景

后端已提供外部渠道白名单（REQ-0192）。前端模型管理页需要：默认只展示白名单渠道模型，并提供「设置外部白名单」入口按需增减。

### 2.2 目标

- 模型管理页（`Models.tsx`）新增「设置外部白名单」按钮，点击打开右侧抽屉，勾选白名单渠道并保存。
- 模型列表默认只展示白名单渠道模型（可开关切换回全量）。

### 2.3 验收条件

- [ ] 顶部工具栏新增「设置外部白名单」按钮。
- [ ] 点击按钮打开右侧抽屉（复用 `Sheet`），列出全部外部渠道（来自 `getModelProviders()`），当前白名单渠道勾选。
- [ ] 保存调用 `PUT /model-management/provider-whitelist`，成功后刷新白名单与模型列表。
- [ ] 模型列表新增「仅看白名单渠道」开关，默认开启；开启时 `searchModels` 传 `whitelistedOnly: true`，且「渠道」筛选下拉只展示白名单渠道；关闭时恢复全量（含「渠道」下拉全量）。

## 3. 技术方案摘要

- `services/modelService.ts` 新增 `getProviderWhitelist()` / `setProviderWhitelist(providers)`。
- `types/index.ts` 新增白名单相关类型（`ProviderWhitelist` 或复用 `{ providers: string[] }`）。
- `Models.tsx`：
  - 新增 `whitelistOnly` state（默认 `true`）。
  - `useQuery` 拉取白名单；`channelOptions` 依据 `whitelistOnly` 过滤。
  - `searchModels` 传 `whitelistedOnly: whitelistOnly`。
  - 新增 `ProviderWhitelistDrawer`（右侧抽屉，勾选渠道，`PUT` 保存）。

### 影响范围

- **后端**：无。
- **前端**：`Models.tsx`、`services/modelService.ts`、`types/index.ts`。
- **数据库**：无。
- **API**：消费 `GET/PUT /model-management/provider-whitelist`（REQ-0192）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0193_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 抽屉内的渠道列表需要展示友好名/官方第三方分组，复用 `channelOptions` 的分组逻辑。
