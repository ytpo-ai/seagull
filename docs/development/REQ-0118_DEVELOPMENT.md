# Development: REQ-0118_AGENT_MG_SEMANTIC_UI_COMPONENTS

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0118](../requirement/REQ-0118_AGENT_MG_SEMANTIC_UI_COMPONENTS.md) |
| 所属 Feature | [Agent BOT Management](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_MG_UI_COMPLIANCE_PLAN](../plan/AGENT_MG_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-11-22（收尾轮 2026-11-23） |
| 状态 | 已完成 |

## 2. 实现摘要

完成全局语义色 + 组件复用（B4 + 收尾轮）：

- `AgentCard`、`AgentListHeader` 工具栏、`Agents` 空态/错误态/分配弹窗，以及 `CreateAgentModal`/`EditAgentModal`/`ModelTestPanel`/`PromptTemplateRefPicker` 的硬编码色全量迁移为语义 token（`bg-card`/`text-foreground`/`bg-muted`/`text-muted-foreground`/`border-input`/`border-border`/`text-destructive`/`text-info`/`text-warning`/`text-success`/`text-primary` 等）。
- 列表标题 `text-2xl` → `text-xl font-semibold`；图标间距用 `gap`。
- 删除 `stores/agentStore.ts` 死代码。
- 复用 `ui/Sheet`（编辑抽屉）、`ui/ConfirmDialog`（二次确认 + 未保存拦截）、`Toast`/`useToast`（反馈）。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `components/agents/AgentCard.tsx` | 语义色 + `gap` 间距 |
| `components/agents/AgentListHeader.tsx` | 标题 `text-xl` + 工具栏语义色 |
| `components/agents/CreateAgentModal.tsx` | 硬编码色 → 语义 token |
| `components/agents/EditAgentModal.tsx` | 硬编码色 → 语义 token |
| `components/agents/ModelTestPanel.tsx` | 硬编码色 → 语义 token |
| `components/PromptTemplateRefPicker.tsx` | 硬编码色 → 语义 token |
| `pages/Agents.tsx` | 空态/错误态/分配弹窗语义色 |
| `stores/agentStore.ts` | 删除（无引用死代码） |

### 后端

无。

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 类型检查通过（前端 `tsc --noEmit`）
- [x] 前端 `npm run build` 通过
- [x] `grep` 校验：上述文件无 `(text|bg|border)-(gray|blue|red|green|amber|indigo|slate|zinc|emerald|white)-*` 残留
- 验证说明：AgentBot 管理相关文件无硬编码色值，暗色主题可用。

## 5. 踩坑记录

- **`-50` 与 `-500` 前缀冲突**：`text-gray-50` 是 `text-gray-500` 的前缀，sed 批量替换需注意顺序；本次用「先取完整 shade 清单、按精确类名替换」避免误替换。
- **语义色 alpha**：`bg-info/10`、`border-warning/30` 等依赖 tailwind `info/warning/success` 为 `rgb(var(--*) / <alpha-value>)` 形式，确认 tailwind.config.js 已支持 alpha 占位符。
- **组件替换未完成**：表单控件（`ui/Button/Input/Select/Textarea`）颜色 token 已对齐，但控件仍未替换为 `ui/*` 组件，属后续一致性收尾。

## 6. 关联 Fix

无。
