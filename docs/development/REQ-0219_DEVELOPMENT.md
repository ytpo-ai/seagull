# Development: REQ-0219_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0219_DEVELOPMENT |
| 关联 Requirement | [REQ-0219](../requirement/REQ-0219_CONNECTOR_KEY_CREATE_MODAL.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [CONNECTOR_KEY_UX_OPTIMIZATION_PLAN](../plan/CONNECTOR_KEY_UX_OPTIMIZATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-12-10 |
| 状态 | 已完成 |

## 2. 实现摘要

将个人中心 Connector Key 创建由「内联 input + 生成按钮」重构为弹窗两步流程：step1 输入 Key 名称（label），step2 展示一次性明文 key + 复制 + 完成，对齐 Project 详情页「Create API Key Modal」交互结构。生成失败错误展示在弹窗内，关闭时清空状态并刷新列表。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| — | 无（`connectorService.registerClient(name)` 已支持 name） |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/pages/PersonalCenter.tsx` | 新增 `showCreateKey` / `generatedKey` 状态；「内联 input + 生成 Key 按钮」与「内联展示新 key + 复制」移入弹窗 step1/step2；`openCreateKey` / `closeCreateKey` 控制开合；关闭时清空 `generatedKey` / `clientName`；复用现有 `copyText` |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 无 |

## 4. 验证结果

- [x] TypeScript typecheck 通过
- [ ] 单元测试通过（前端无针对该页面的单测）
- [ ] 功能验证通过（弹窗交互为前端 UI，未跑 E2E）
- 验证说明：commit `a16977ac` 提交说明注明「复用现有 copyText，TypeScript typecheck 通过」。

## 5. 踩坑记录

无。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
