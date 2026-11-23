# Development: REQ-0116_AGENT_BOT_LIST_CARD_REFACTOR（AgentBot 列表页 + 卡片重构）

> 关联 Plan：`docs/plan/AGENT_MG_UI_COMPLIANCE_PLAN.md` · Requirement：`docs/requirement/REQ-0116_AGENT_BOT_LIST_CARD_REFACTOR.md`

## 1. 结论

以 `docs/rules/UI.md` 为标准，完成 AgentBot 列表页与卡片重构：

- 菜单「AgentBot」→「Bot」；卡片信息重排（角色+职级合并、加技能标签、删已认领角标、删岗位模版区块）。
- 卡片标题可点进详情，移除「详情」按钮；认领按钮移到原详情位并按身份显示文字（管理员「分配」/成员「认领」）。
- 低频操作（编辑/启停/删除）折叠进「⋯ 更多」下拉（@headlessui/react `Menu`）。
- 删除/释放/停用改 `ConfirmDialog` 二次确认；列表侧 `alert` → `Toast`；mutation 补 `onError`。
- 补客户端排序 + 错误态 + 空态引导。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| 详情入口 | 卡片标题可点击进详情（hover 下划线），移除独立「详情」按钮 |
| 认领按钮 | 管理员固定显示「分配」（打开成员选择弹窗）；成员按认领态显示「认领/释放认领/已被认领」 |
| 操作收敛 | 开始聊天 + 认领/分配为高频可见；编辑/启停/删除进「⋯」`Menu` 下拉 |
| 二次确认 | 删除/释放用 `variant="danger"`，启停用 `variant="default"` |
| 排序 | 客户端排序（默认/名称/创建时间），分页因后端 `GET /agents` 无分页参数暂缓 |

## 3. 实现改动

- `components/Layout.tsx`：菜单名 `AgentBot` → `Bot`。
- `components/agents/AgentCard.tsx`：整卡重构（信息重排 + 操作收敛 + 语义色）。
- `components/agents/AgentListHeader.tsx`：新增「排序」下拉；标题 `text-xl`。
- `components/agents/types.ts`：`AgentCardProps` 精简（移除模版/详情相关 prop，新增 `isAdmin`）；新增 `AgentSort`。
- `pages/Agents.tsx`：`window.confirm`/`alert` → `ConfirmDialog`/`Toast`；mutation 补 `onError`；新增排序/错误态/空态引导；移除岗位模版相关 mutation。
- `components/agents/hooks/useAgentListData.ts`：暴露 `agentsError`/`refetchAgents`。
- `stores/agentStore.ts`：死代码删除（归入 REQ-0118）。

## 4. 验证结果

- `tsc --noEmit` 通过；`npm run build`（`tsc && vite build`）通过。
- 删除/释放/启停均二次确认；列表侧无 `window.confirm`/`alert`。

## 5. 遗留 / 待确认

- 分页（UI-11）已在收尾轮补齐：后端 `GET /agents` 支持 `page/pageSize/sort/keyword/tier`（`agent.service.ts:getAllAgentsPaginated` + controller），前端 `useAgentListData` 分页查询 + `Agents.tsx` 分页控件；`tsc`/`npm run build` 通过。
- 「分配」成员选择弹窗仍为自定义 overlay，后续可复用 `ui/Sheet` 统一。
