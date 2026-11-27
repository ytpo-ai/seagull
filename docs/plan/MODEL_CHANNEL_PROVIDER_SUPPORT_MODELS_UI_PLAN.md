# Plan: 渠道编辑「支持模型」Tab 展示与搜索优化

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0272 |
| 所属 Feature | [Model Channel（模型接入渠道与模型库）](../feature/AGENT_MODEL_CHANNEL.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | session-9bf0c8ef-f3e6-4754-b068-9852937b2d9f |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-11-27 |

## 2. 背景

「渠道管理 → 渠道编辑 → 支持模型」Tab 当前展示信息不足：

- 「支持的模型」仅以胶囊显示模型名，无法区分同名模型、看不到模型 id 与外部提供商。
- 「模型添加列表」未显示模型 id，且用「加载更多」而非分页，模型量大时体验较差。
- 「测试模型」下拉仅显示模型名，无法区分同名模型。
- 搜索关键词仅匹配 `name/model/id`，无法按外部提供商（provider）或系列（family）检索。

## 3. 目标

- 三处展示统一补充「模型名 + id + 外部提供商」信息，支持的模型增加删除按钮。
- 模型添加列表改为「上一页 / 下一页 + 第 X/Y 页」分页。
- 搜索支持模型名 / id / 外部提供商 / 系列的模糊匹配。

## 4. 执行步骤

1. [ ] 后端 `searchModels` 关键词 `$or` 扩展 `provider`、`family` 字段
2. [ ] 前端「支持的模型」改为列表行（模型名 + id + 外部提供商）+ 删除按钮
3. [ ] 前端「模型添加列表」行内容补 id，并改为分页控件
4. [ ] 前端「测试模型」下拉显示模型名 + id + 外部提供商，更新搜索 placeholder
5. [ ] 前后端 lint/build/typecheck 验证
6. [ ] 更新 feature 追溯表并提交代码

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0157 | 渠道编辑「支持模型」Tab 展示与搜索优化 | [链接](../requirement/REQ-0157_PROVIDER_SUPPORT_MODELS_UI.md) | in-progress |

## 6. 关键影响点

- **后端**：`app/backend/apps/agents/src/modules/models/model-management.service.ts`（搜索 `$or` 扩展）
- **前端**：`app/frontend/src/pages/Providers.tsx`（`ModelMultiSelect` + `ProviderEditDrawer`）
- **数据库**：无
- **API**：`GET /model-management/search` 关键词匹配范围扩大（向后兼容）
- **文档**：feature 追溯表、plan/requirement 索引

## 7. 风险与依赖

- `provider`/`family` 字段在 `agent_model_registry` 已存在且已建索引，无 schema 变更。
- 搜索范围扩大后 `$or` 命中量上升，依赖已有索引与分页（pageSize 上限 200），风险可控。

## 8. 备注

- 纯展示与检索优化，不改变模型增删的持久化逻辑与渠道 DTO。
