# Requirement: REQ-0116_AGENT_BOT_LIST_CARD_REFACTOR

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0116 |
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

AgentBot 列表页（`pages/Agents.tsx` + `components/agents/AgentCard.tsx`）存在卡片信息布局杂乱、操作堆叠、原生 `alert`/`confirm`、无排序/分页、四态缺失等问题，与 `docs/rules/UI.md` 冲突。

### 2.2 目标

1. 卡片信息重排：角色 + 职级合并展示（「技术专家 - 经理层」）；模型/工具标签后加「技能」标签；移除右上角「已认领」角标。
2. 标题可点进详情，移除「详情」按钮；认领按钮移到原详情位，按登录身份显示文字（管理员→「分配」，成员→「认领」）。
3. 「设为岗位模版」移出卡片（迁入编辑-基础信息，见 REQ-0117）。
4. 卡片操作收敛 ≤ 3（低频编辑/删除/停用折叠进「更多」）。
5. 菜单「AgentBot」→「Bot」。
6. 移除 `getFounderRole` 硬编码。
7. 删除/释放/停用改 `ConfirmDialog` 二次确认；列表侧 `alert` → Toast；mutation 补 `onError`。
8. 补齐排序 + 分页 + 错误态/权限态/空态引导。

### 2.3 验收条件

- [ ] 菜单显示「Bot」。
- [ ] 卡片角色与职级合并展示；出现「技能 N」标签。
- [ ] 点击卡片名称进入详情；无「详情」按钮。
- [ ] 认领按钮按身份显示「分配」/「认领」，位于原详情按钮位置。
- [ ] 卡片不再出现「已认领」角标与「设为岗位模版」区块。
- [ ] 删除/释放/停用均二次确认；无 `window.confirm`/`alert`（列表侧）。
- [ ] 列表支持排序与分页；错误/权限/空态均有呈现。

## 3. 技术方案摘要

纯前端改动，复用 `components/ui/ConfirmDialog`、`components/Toast.tsx` + `hooks/useToast`、`@headlessui/react` Menu（更多操作下拉）。分页/排序需确认 `GET /agents` 是否支持 `page/pageSize/sort`，不支持则拆出后置。

### 影响范围

- **后端**：`GET /agents` 分页/排序参数（可选）。
- **前端**：`pages/Agents.tsx`、`components/agents/AgentCard.tsx`、`AgentListHeader.tsx`、`components/Layout.tsx`、`hooks/useAgentListData.ts`。
- **数据库**：无。
- **API**：`GET /agents` 增加 `page/pageSize/sort`（可选）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0116_DEVELOPMENT.md) | 已创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|

## 5. 备注

工具编辑相关问题（UI-05/06/22）不在本需求范围，后续单独立项。
