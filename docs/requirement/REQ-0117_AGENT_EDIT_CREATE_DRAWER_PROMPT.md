# Requirement: REQ-0117_AGENT_EDIT_CREATE_DRAWER_PROMPT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0117 |
| 所属 Feature | [Agent BOT Management（Agent BOT 管理）](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_MG_UI_COMPLIANCE_PLAN](../plan/AGENT_MG_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-review |
| 创建日期 | 2026-11-22 |
| 最后更新 | 2026-11-22 |

## 2. 需求描述

### 2.1 背景

创建/编辑弹窗（`CreateAgentModal.tsx` / `EditAgentModal.tsx`）以居中弹窗承载多字段复杂表单，Prompt 直接平铺模板编辑 UI，tier/provider 下拉显示原始枚举，`getProviderColor` 硬编码色值，Config JSON 暴露粗糙，与 `docs/rules/UI.md` 冲突。

### 2.2 目标

1. 编辑改右侧抽屉（`Sheet`）。
2. Prompt 编辑改为「从模版库导入」小按钮 + 弹窗（弹窗内场景/角色筛选 + 搜索）。
3. 「设为岗位模版」迁入编辑-基础信息，放在「层级」下。
4. tier / provider 下拉枚举本地化（去掉 `core_kernel（高管层）` 等原始值）。
5. 未保存变更离开拦截。
6. Config JSON 收敛为「高级配置」折叠区。
7. 技能 `slug` 弱化/移除；`getProviderColor` 硬编码色 → 语义色。
8. 创建弹窗同步合规（`alert` → Toast/内联错误；`onError` 兜底）。

### 2.3 验收条件

- [ ] 编辑以右侧抽屉呈现。
- [ ] Prompt 不再平铺模板编辑，改为「从模版库导入」按钮触发弹窗，弹窗支持场景/角色筛选 + 搜索。
- [ ] 岗位模版在编辑-基础信息-层级下可见可操作。
- [ ] tier/provider 下拉不出现原始枚举值。
- [ ] 编辑有未保存变更离开拦截。
- [ ] Config JSON 折叠在「高级配置」区。
- [ ] 无 `alert`（创建/编辑侧），无硬编码 provider 色值。

## 3. 技术方案摘要

复用 `components/ui/Sheet`、`ConfirmDialog`、`Toast`；Prompt 导入复用 `promptRegistryService` 的场景/角色筛选接口，需确认其搜索能力是否足够。抽屉化涉及表单状态从居中弹窗迁移到 Sheet，保持多 tab（模型/工具/技能/基础信息）结构。

### 影响范围

- **后端**：无。
- **前端**：`components/agents/EditAgentModal.tsx`、`CreateAgentModal.tsx`、`components/PromptTemplateRefPicker.tsx`、`components/ui/Sheet.tsx`。
- **数据库**：无。
- **API**：复用 `promptRegistryService`（如需补搜索，评估扩展）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0117_DEVELOPMENT.md) | 已创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|

## 5. 备注

创建弹窗是否也改抽屉为讨论项（§3 建议复杂表单用抽屉）。
