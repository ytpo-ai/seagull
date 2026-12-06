# Requirement: REQ-0119_AGENT_DETAIL_BASIC_INFO_TAB

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0119 |
| 所属 Feature | [Agent BOT Management（Agent BOT 管理）](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_MG_UI_COMPLIANCE_PLAN](../plan/AGENT_MG_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-review |
| 创建日期 | 2026-11-23 |
| 最后更新 | 2026-11-23 |

## 2. 需求描述

### 2.1 背景

从 Bot 列表页点击 Bot 名进入详情页（`pages/AgentDetail.tsx`）后，详情页只有 `Session / 日志 / 备忘录 / 交接` 四个 Tab，只承载运营数据。
用户无法在详情页查看该 Bot 的**模型、技能、工具、基础设置**，也不能就地编辑/删除/发起交接，必须退回列表页在卡片菜单里操作。详情页缺少「Bot 单点信息中心」的定位。

### 2.2 目标

1. 详情页新增「**基础信息**」Tab（默认激活），**只读**展示基础设置、模型、技能、工具、其它信息。
2. 详情页头部提供「编辑」「删除」按钮，**复用列表页**的编辑抽屉（`EditAgentModal`）与删除确认（`ui/ConfirmDialog` + `deleteAgentMutation`）。
3. 详情页头部提供「交接」按钮，点击打开**右侧抽屉**承载现有交接能力（`HandoverTab` 内容 + `ui/Sheet`）。
4. 「交接」从详情页 Tab 栏移除（收敛为单入口），保留 `?tab=handover` 深链自动展开抽屉。

### 2.3 验收条件

- [ ] 详情页 Tab 栏为 `基础信息 | Session | 日志 | 备忘录`，默认停在「基础信息」。
- [ ] 「基础信息」只读展示：基础设置（名称、描述、角色、职级、岗位、创建时间、能力集、Prompt 折叠查看）；模型名称/渠道/API Key/每日 Cost 额度；已绑定技能（默认激活标注）；已绑定工具（命名空间）。
- [ ] 所有 id/枚举均解析为名称展示，无原始 id 上屏（UI.md §5.1.1）。
- [ ] 点击「编辑」打开与列表页一致的编辑抽屉；保存成功后详情页信息即时刷新，列表页缓存同步失效。
- [ ] 点击「删除」弹出二次确认；确认后 Toast 提示并跳回 `/agents`，列表不再出现该 Bot。
- [ ] 点击「交接」打开右侧抽屉，展示现有交接发起表单与交接历史；交接成功后详情页状态徽标与交接历史即时刷新。
- [ ] `/agents/:id?tab=handover` 进入详情即自动展开交接抽屉。
- [ ] 技能/工具/API Key 无数据或已下线时有占位与空态引导，不出现空白区块。
- [ ] `tsc` 与 `npm run build` 通过。

## 3. 技术方案摘要

### 3.1 信息展示

新增 `components/agent-detail/BasicInfoTab.tsx`（纯视图 + 本地 name 解析），按信息卡分组：

| 分组 | 字段 | 数据来源 |
|------|------|----------|
| 基础设置 | 名称、描述、角色、职级、岗位、创建时间、能力集、Prompt（折叠） | `Agent` 字段 + `roleMap` / `getTierLabel` / `POSITION_OPTIONS` |
| 模型 | 模型名称、渠道名、API Key 名称、每日 Cost 额度 | `agent.model`、`providers`、`api-keys`、`extractDailyCostBudgetLimit(agent.config)` |
| 技能 | 已绑定技能名标签，`defaultActiveSkillIds` 成员标「默认」 | `agent.skills` / `defaultActiveSkillIds` + `skills-active` |
| 工具 | 已绑定工具名 + 命名空间 | `agent.tools` + `tools`（`getToolNamespaceDisplay`） |

### 3.2 复用已有能力（不新增后端接口）

- 编辑：`components/agents/EditAgentModal.tsx`（已是 `ui/Sheet` 抽屉）。
- 删除：`ui/ConfirmDialog` + `useAgentListData().deleteAgentMutation`。
- 交接：`components/agent-detail/HandoverTab.tsx` 原样复用，外层包 `ui/Sheet`（标题「岗位交接」）。
- 表单依赖（模型/工具/权限集/角色）：复用 `useAgentListData()`，其查询 key（`models` / `tools` / `agentToolPermissionSets` / `agentBusinessRoles`）与列表页共享，无重复请求。

### 3.3 状态同步

编辑/删除/交接成功后统一失效：`agent-detail(agentId)`、`agents`、`agent-handovers`。删除成功后 `navigate('/agents')`。

### 影响范围

- **后端**：无（全部字段来自 `GET /agents/:id`）。
- **前端**：`pages/AgentDetail.tsx`、新增 `components/agent-detail/BasicInfoTab.tsx`、`components/agent-detail/index.ts`、`components/agent-detail/hooks/useAgentDetail.ts`（补充 name 解析查询）。
- **数据库**：无。
- **API**：无新增/变更。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0119_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

1. 本需求对应 Plan 中 `UI-36 / UI-37 / UI-38`（§3「用户第三轮诉求」）与 `B6` 批次。
2. 「交接」Tab 移除为已确认产品决策；`HandoverTab` 组件本体与导出保持不变，避免影响其它引用。
3. 只读信息展示不得显示原始 id/枚举（沿用 UI-05/06 的教训），缺失映射时显示「已下线/未知」占位。
4. 头部操作最终形态（2026-11-23 调整）：三个按钮收敛为 `…` 更多操作菜单，避免详情页头部按钮堆叠。
5. 信息分组最终形态（2026-11-23 调整）：能力集与 Prompt 并入「基础设置」，取消独立「其它设置」卡；权限数量与状态字段不展示（状态已在页面头部徽标呈现）。
