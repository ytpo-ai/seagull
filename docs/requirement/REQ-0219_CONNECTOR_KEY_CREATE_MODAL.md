# Requirement: REQ-0219_CONNECTOR_KEY_CREATE_MODAL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0219 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [CONNECTOR_KEY_UX_OPTIMIZATION_PLAN](../plan/CONNECTOR_KEY_UX_OPTIMIZATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-12-11 |
| 最后更新 | 2026-12-11 |

## 2. 需求描述

### 2.1 背景

个人中心的 Connector Key 创建原本是「内联输入框 + 生成按钮」的平铺式交互，缺少「点击创建 → 弹窗输入 label → 展示 key → 复制」的标准弹窗流程。Project 详情页已有标准「Create API Key Modal」可参考。

### 2.2 目标

把 Connector Key 创建改为弹窗两步流程：step1 输入 Key 名称（label），step2 展示一次性明文 key + 复制 + 完成，对齐 Project key 创建弹窗交互。

### 2.3 验收条件

- [x] 点击「生成 Key」打开弹窗，step1 输入 Key 名称（label）
- [x] 生成后在弹窗 step2 展示明文 key（仅一次），可复制
- [x] 关闭弹窗后清空 `generatedKey` / `clientName`，列表刷新出现新 key
- [x] 再次打开无残留状态

## 3. 技术方案摘要

重构 `app/frontend/src/pages/PersonalCenter.tsx`：新增 `showCreateKey` / `generatedKey` 状态，将「内联 input + 生成按钮」与「内联展示新 key + 复制」移入弹窗 step1/step2，复用现有 `copyText`，交互结构参考 `ProjectDetail.tsx` 的「Create API Key Modal」。

### 影响范围

- **后端**：无（`connectorService.registerClient(name)` 已支持 name）
- **前端**：`app/frontend/src/pages/PersonalCenter.tsx`
- **数据库**：无
- **API**：无接口变更

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0219_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

需求原编号 REQ-0214 与全局编号 `AGENT_BOT_IDENTITY_STABILIZATION_PLAN` 的 REQ-0214 冲突，收尾时重新分配为 REQ-0219。
