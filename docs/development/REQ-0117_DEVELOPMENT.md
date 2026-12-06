# Development: REQ-0117_AGENT_EDIT_CREATE_DRAWER_PROMPT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0117](../requirement/REQ-0117_AGENT_EDIT_CREATE_DRAWER_PROMPT.md) |
| 所属 Feature | [Agent BOT Management](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_MG_UI_COMPLIANCE_PLAN](../plan/AGENT_MG_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-11-22 |
| 状态 | 已完成 |

## 2. 实现摘要

完成创建/编辑弹窗交互重构（B2 + B3）：

- 编辑 Agent 由居中弹窗改为右侧抽屉（`ui/Sheet`），标题/取消/保存移入抽屉 footer。
- Prompt 编辑改为「从模版库导入」小按钮 + 弹窗；`PromptTemplateRefPicker` 迁入弹窗并新增 scene/role 搜索框。
- 「设为岗位模版」迁入编辑-基础信息，放在「层级」下（仅 `human-exclusive-assistant` 角色可见）。
- tier 下拉枚举本地化；`getProviderColor` 硬编码色 → 语义徽标；技能 `slug` 展示移除。
- 编辑加未保存变更离开拦截（`ConfirmDialog`）；Config JSON 折叠为「高级配置」。
- 创建弹窗 `alert` → `Toast`；tier 枚举本地化。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `components/agents/EditAgentModal.tsx` | 居中弹窗 → `Sheet`；`alert` → `Toast`；新增岗位模版、Prompt 导入弹窗、Config 折叠、未保存拦截 |
| `components/agents/CreateAgentModal.tsx` | `alert` → `Toast`；tier 枚举本地化 |
| `components/PromptTemplateRefPicker.tsx` | 新增 scene/role 搜索框（按关键词过滤下拉） |
| `components/agents/constants.ts` | 复用 `POSITION_OPTIONS`（岗位模版岗位选项） |

### 后端

无。

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 类型检查通过（前端 `tsc --noEmit`）
- [x] 前端 `npm run build` 通过
- [x] 功能验证通过（用户已确认编辑抽屉、Prompt 导入、岗位模版流程正常）
- 验证说明：编辑以右侧抽屉呈现；Prompt 不再平铺模板编辑；tier/provider 下拉无原始枚举；有未保存变更离开拦截。

## 5. 踩坑记录

- **`getProviderColor` inline style**：原按 provider 硬编码 hex + `style={{ backgroundColor }}`，违反 §5.6.21。解法：删除函数，改用 `bg-muted text-muted-foreground` 中性徽标。
- **岗位模版独立于保存**：岗位模版走 `agentService.setAssistantTemplate/clearAssistantTemplate`（独立 POST/DELETE），与「保存变更」分开；`isExclusiveAssistant` 由 `selectedRoleCode === 'human-exclusive-assistant'` 动态计算。

## 6. 关联 Fix

无。
