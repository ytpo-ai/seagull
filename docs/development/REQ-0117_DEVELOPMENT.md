# Development: REQ-0117_AGENT_EDIT_CREATE_DRAWER_PROMPT（创建/编辑弹窗抽屉化 + Prompt 导入）

> 关联 Plan：`docs/plan/AGENT_MG_UI_COMPLIANCE_PLAN.md` · Requirement：`docs/requirement/REQ-0117_AGENT_EDIT_CREATE_DRAWER_PROMPT.md`

## 1. 结论

- 编辑 Agent 由居中弹窗改为右侧抽屉（`ui/Sheet`），标题/取消/保存移入抽屉 footer。
- Prompt 编辑改为「从模版库导入」小按钮 + 弹窗，`PromptTemplateRefPicker` 迁入弹窗并新增 scene/role 搜索框。
- 「设为岗位模版」迁入编辑-基础信息，放在「层级」下（仅专属助理角色可见）。
- tier 下拉枚举本地化；`getProviderColor` 硬编码色 → 语义徽标；技能 `slug` 展示移除。
- 编辑加未保存变更离开拦截（`ConfirmDialog`）；Config JSON 折叠为「高级配置」。
- 创建弹窗 `alert` → `Toast`。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| 编辑承载 | `Sheet`（右侧抽屉），width `max-w-3xl` |
| Prompt 导入 | 「从模版库导入」按钮 → 弹窗（含 scene/role 筛选 + 搜索），应用时回填 `systemPrompt` |
| 岗位模版 | 仅 `human-exclusive-assistant` 角色可见；设/取消走 `agentService.setAssistantTemplate/clearAssistantTemplate`（独立于保存） |
| Config JSON | 折叠为「高级配置（Config JSON）」，默认收起 |
| 未保存拦截 | 有关闭离开时弹 `ConfirmDialog`（danger） |

## 3. 实现改动

- `components/agents/EditAgentModal.tsx`：居中弹窗 → `Sheet`；`alert` → `Toast`；新增岗位模版、Prompt 导入弹窗、Config 折叠、未保存拦截。
- `components/agents/CreateAgentModal.tsx`：`alert` → `Toast`；tier 枚举本地化。
- `components/PromptTemplateRefPicker.tsx`：新增 scene/role 搜索框。
- `components/agents/constants.ts`：`POSITION_OPTIONS` 复用。

## 4. 验证结果

- `tsc --noEmit` 通过；`npm run build` 通过。

## 5. 遗留 / 待确认

- 创建弹窗是否也改抽屉（讨论项）本次未改，仍为居中弹窗。
- 创建弹窗的 Prompt/Config 仍为平铺，未同步折叠（可后续对齐编辑侧交互）。
