# Development: REQ-0133_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0133_DEVELOPMENT |
| 关联 Requirement | [REQ-0133](../requirement/REQ-0133_EXTERNAL_CHANNEL_FILTER_UI.md) |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_EXTERNAL_CHANNEL_FILTER_PLAN](../plan/MODEL_CHANNEL_EXTERNAL_CHANNEL_FILTER_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-9cf7fb13-b4a0-4cb0-a71d-bad8b4cca4bb |
| 开发日期 | 2026-11-25 |
| 状态 | 已完成 |

## 2. 实现摘要

在 REQ-0132 基础上，前端补齐「外部渠道」展示与可搜索筛选：

- 前端 `AIModel.provider` 类型放宽为 `string`。
- 新增可复用组件 `ExternalChannelSelect`（Headless UI `Combobox`），支持「全部」选项 + 输入过滤（匹配 provider key / 友好名）+ 数量展示，单次渲染截断 100 条防卡顿。
- `modelService` 新增 `getModelProviders()` 消费 `GET /model-management/providers`。
- `Models.tsx`：卡片/表格新增「外部渠道」字段（`provider` key），provider 徽标对未知渠道改显原始 key；顶部「提供商」筛选改为可搜索下拉。
- `Providers.tsx` `ModelMultiSelect`：渠道筛选由硬编码 `getModelCategories()` 改为 `getModelProviders()` + `ExternalChannelSelect`，候选行展示 `provider`。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `types/index.ts` | `AIModel.provider` 由 11 个联合字面量 → `string` |
| `components/ui/ExternalChannelSelect.tsx`（新增） | Headless UI `Combobox` 可搜索单选：`全部` + 过滤 + 截断 100 + 友好名/key/数量 |
| `services/modelService.ts` | 新增 `getModelProviders()` |
| `pages/Models.tsx` | 卡片「外部渠道 & Model ID」双字段；表格「Provider」列改名「外部渠道」；顶部筛选改 `ExternalChannelSelect`；新增 `providerDisplayName()` 辅助 |
| `pages/Providers.tsx` | `ModelMultiSelect` 用 `providerOptions` + `ExternalChannelSelect` 替换硬编码渠道按钮；移除未用 `useMemo` |

### 后端

无。

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 前端 `tsc --noEmit` 通过（0 错误，含 `noUnusedLocals`）
- [x] 前端 `vite build` 通过（1458 模块，无编译错误）

## 5. 踩坑记录

- **`noUnusedLocals`**：前端 `tsconfig` 开启 `noUnusedLocals`，替换 `ModelMultiSelect` 的硬编码渠道按钮后，`useMemo` 与 `categories` 成为未用变量，需一并移除，否则 `tsc` 报错。
- **Headless UI `Combobox` 的 `displayValue`**：需要根据 `value`（provider key 或 `'all'`）反查选项 label，选中后手动清空 `query`，避免面板重开时残留旧搜索词。
- **`models.dev` provider 与 `PROVIDER_CONFIG`**：226 渠道中仅 ~10 个头部渠道有友好名，`providerDisplayName()` 对未知渠道回退原始 key（如 `inco` / `adzuki`），保证外部渠道维度可见。

## 6. 关联 Fix

无。
