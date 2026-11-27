# Requirement: REQ-0157_PROVIDER_SUPPORT_MODELS_UI

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0157 |
| 所属 Feature | [Model Channel（模型接入渠道与模型库）](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [渠道编辑「支持模型」Tab 展示与搜索优化](../plan/MODEL_CHANNEL_PROVIDER_SUPPORT_MODELS_UI_PLAN.md) |
| 需求管理 ID | — |
| Agent Name | dsh |
| Agent Session | session-9bf0c8ef-f3e6-4754-b068-9852937b2d9f |
| 状态 | in-progress |
| 创建日期 | 2026-11-27 |
| 最后更新 | 2026-11-27 |

## 2. 需求描述

### 2.1 背景

渠道编辑「支持模型」Tab 现有展示信息不足、分页缺失、搜索范围窄。

### 2.2 目标

1. 「支持的模型」列表显示模型名 + id + 外部提供商，行尾提供删除图标按钮。
2. 「模型添加列表」显示模型名 + id + 外部提供商，并提供「上一页 / 下一页 / 第 X/Y 页」分页。
3. 「测试模型」下拉显示模型名 + id + 外部提供商。
4. 搜索支持模型名 / id / 外部提供商 / 系列的模糊匹配。

### 2.3 验收条件

- [ ] 支持的模型每条显示模型名、id、外部提供商，删除按钮可移除对应模型
- [ ] 模型添加列表每条显示模型名、id、外部提供商，分页上一页/下一页可用且显示当前页/总页数
- [ ] 测试模型下拉每个选项包含外部提供商信息
- [ ] 搜索关键词可命中外部提供商、系列（如输入 `openai`、`kimi` 可检索到对应模型）

## 3. 技术方案摘要

- 后端 `searchModels`：关键词 `$or` 由 `[{name},{model},{id}]` 扩展为 `[{name},{model},{id},{provider},{family}]`。
- 前端 `ModelMultiSelect`：已选模型由胶囊改为列表行；添加列表行显示 name/id/provider，`加载更多` 改为分页；`ProviderEditDrawer` 测试下拉补充 provider。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/models/model-management.service.ts`
- **前端**：`app/frontend/src/pages/Providers.tsx`
- **数据库**：无
- **API**：`GET /model-management/search` 关键词匹配范围扩大（向后兼容）

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0157_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 纯展示与检索优化，不改动模型持久化与渠道 DTO。
