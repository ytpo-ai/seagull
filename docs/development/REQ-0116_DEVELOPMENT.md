# Development: REQ-0116_AGENT_BOT_LIST_CARD_REFACTOR

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0116](../requirement/REQ-0116_AGENT_BOT_LIST_CARD_REFACTOR.md) |
| 所属 Feature | [Agent BOT Management](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_MG_UI_COMPLIANCE_PLAN](../plan/AGENT_MG_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-11-22（收尾轮 2026-11-23） |
| 状态 | 已完成 |

## 2. 实现摘要

以 `docs/rules/UI.md` 为标准，完成 AgentBot 列表页 + 卡片重构（B1）：

- 菜单「AgentBot」→「Bot」；卡片角色 + 职级合并展示、加「技能」标签、删「已认领」角标与「岗位模版」区块。
- 标题可点进详情（移除「详情」按钮）；认领按钮移到原详情位并按身份显示文字（管理员「分配」/成员「认领」）。
- 低频操作（编辑/启停/删除）折叠进「⋯ 更多」下拉（@headlessui `Menu`）。
- 删除/释放/停用改 `ConfirmDialog` 二次确认；列表侧 `alert` → `Toast`；mutation 补 `onError`。
- 收尾轮补齐 UI-11：后端 `GET /agents` 分页/排序/搜索/层级筛选 + 前端分页控件 + 搜索防抖。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `components/Layout.tsx` | 菜单名 `AgentBot` → `Bot` |
| `components/agents/AgentCard.tsx` | 整卡重构：信息重排 + 操作收敛 + 语义色 |
| `components/agents/AgentListHeader.tsx` | 新增「排序」下拉；标题 `text-xl`；工具栏语义色 |
| `components/agents/types.ts` | `AgentCardProps` 精简（移除模版/详情 prop，新增 `isAdmin`）；新增 `AgentSort` |
| `pages/Agents.tsx` | `window.confirm`/`alert` → `ConfirmDialog`/`Toast`；mutation 补 `onError`；排序/错误态/空态引导；分页控件 + 搜索防抖 |
| `components/agents/hooks/useAgentListData.ts` | 暴露 `agentsError`/`refetchAgents`；分页查询（`keepPreviousData`） |
| `services/agentService.ts` | 新增 `getAgentsPaginated` |
| `stores/agentStore.ts` | 删除（无引用死代码，归 REQ-0118） |

### 后端

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/modules/agents/agent.service.ts` | 新增 `getAllAgentsPaginated`（DB 级 `skip/limit` + `countDocuments`，支持 keyword/tier/sort） |
| `apps/agents/src/modules/agents/agent.controller.ts` | `GET /agents` 解析 `page/pageSize/sort/keyword/tier`，返回 `{ items, total, page, pageSize, totalPages }` |

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 类型检查通过（前端 `tsc --noEmit`、后端 `nest build agents`）
- [x] 前端 `npm run build` 通过
- [x] 功能验证通过（用户已确认卡片/抽屉/Prompt 导入/分页流程正常）
- 验证说明：删除/释放/停用均二次确认；列表侧无 `window.confirm`/`alert`；分页/排序/搜索/层级筛选走服务端。

## 5. 踩坑记录

- **状态声明顺序**：`useAgentListData({ tierFilter, searchKeyword, sortBy, page, ... })` 引用了后文才声明的 state，触发 TS `used before declaration`。解法：把 `tierFilter/searchKeyword/sortBy/page/debouncedSearch` 提前到 hook 调用之前声明。
- **对象方法残留双逗号**：编辑 `agentService.ts` 时，old_string 未包含原 `getAgents` 结尾的逗号，导致新方法后出现 `},,`。解法：定位后删除多余逗号，`tsc` 复核。
- **分页与客户端筛选冲突**：分页移到服务端后，客户端 `filteredAgents/sortedAgents` 会只过滤当前页。解法：搜索/层级/排序全部下推服务端，删除客户端过滤/排序 memo。

## 6. 关联 Fix

无。
