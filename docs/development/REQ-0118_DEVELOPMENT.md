# Development: REQ-0118_AGENT_MG_SEMANTIC_UI_COMPONENTS（语义色 + 组件复用）

> 关联 Plan：`docs/plan/AGENT_MG_UI_COMPLIANCE_PLAN.md` · Requirement：`docs/requirement/REQ-0118_AGENT_MG_SEMANTIC_UI_COMPONENTS.md`

## 1. 结论

- `AgentCard.tsx` 整卡改用语义 token（`bg-card`/`text-foreground`/`bg-muted`/`text-muted-foreground`/`bg-success`/`text-destructive` 等），暗色主题可用。
- 列表标题 `text-2xl` → `text-xl font-semibold`；图标间距用 `gap`。
- 删除 `stores/agentStore.ts` 死代码（接口数据进全局状态的遗留）。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| 状态色 | 活跃=`bg-success/10 text-success`；非活跃=`bg-muted text-muted-foreground` |
| 危险色 | 删除/释放=`text-destructive` / `bg-destructive/10` / `border-destructive/30` |
| 组件复用 | 本轮复用 `Sheet`/`ConfirmDialog`/`Toast`（抽屉、确认、提示）；表单控件 `Button/Input/Select/Textarea` 复用留待后续全量迁移 |

## 3. 实现改动

- `components/agents/AgentCard.tsx`：语义色 + `gap` 间距。
- `components/agents/AgentListHeader.tsx`：标题 `text-xl` + 语义色。
- `stores/agentStore.ts`：删除（无引用死代码）。

## 4. 验证结果

- `tsc --noEmit` 通过；`npm run build` 通过。

## 5. 遗留 / 待确认

- 弹窗内部硬编码色已在收尾轮全量迁移到语义 token（`CreateAgentModal`/`EditAgentModal`/`ModelTestPanel`/`PromptTemplateRefPicker`/`Agents` 弹窗），`grep` 无残留。
- 表单控件（`ui/Button/Input/Select/Textarea`）的组件替换迁移仍未完成（颜色 token 已对齐，但控件仍未替换为 `ui/*` 组件）。
