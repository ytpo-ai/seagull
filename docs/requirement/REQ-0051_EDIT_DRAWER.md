# Requirement: REQ-0051_EDIT_DRAWER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-009 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_PROVIDER_MANAGEMENT_OPTIMIZATION_PLAN](../plan/MODEL_CHANNEL_PROVIDER_MANAGEMENT_OPTIMIZATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-11-12 |
| 最后更新 | 2026-11-12 |

## 2. 需求描述

### 2.1 背景

渠道编辑当前用居中模态框，测试/删除按钮散落在列表行内（也是此前"右侧操作按钮显示不全"的诱因之一）。用户希望编辑以右侧抽屉展示，测试/删除按钮移入编辑抽屉内。

### 2.2 目标

渠道编辑改为右侧抽屉，测试/删除按钮集中在抽屉内。

### 2.3 验收条件

- [ ] 渠道编辑改为右侧抽屉（参照现有 `Scheduler.tsx` 抽屉样式，右滑入）
- [ ] 抽屉内包含：名称、协议类型、Base URL、API Key（留空不修改）、模型管理
- [ ] 「测试连通」「删除」按钮移入抽屉底部/操作区
- [ ] 列表行内不再展示测试/删除按钮（仅保留「编辑」入口或点击行打开抽屉）

## 3. 技术方案摘要

- 前端 `Providers.tsx`：新增 `ProviderEditDrawer` 组件（`fixed inset-y-0 right-0` + 遮罩），替换 `ProviderEditModal`；删除内联测试/删除按钮，改为行内「编辑」打开抽屉
- 抽屉内复用 REQ-008 的模型管理 + 连通性测试

### 影响范围

- **后端**：无
- **前端**：`pages/Providers.tsx`
- **数据库**：无
- **API**：无新增

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0051_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 创建渠道保持现有模态框不变（仅编辑抽屉化）
- 抽屉宽度建议 `max-w-xl` 或 `max-w-2xl`
