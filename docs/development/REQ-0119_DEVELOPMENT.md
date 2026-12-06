# Development: REQ-0119_AGENT_DETAIL_BASIC_INFO_TAB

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
| 完成日期 | 2026-11-23 |
| 关联提交 | `feat(frontend): Bot 详情页新增基础信息 Tab 与编辑/删除/交接入口` |

## 2. 实现摘要

Bot 详情页（`/agents/:id`）从「只有运营数据」补齐为「Bot 单点信息中心」：

1. 新增只读「基础信息」Tab，默认激活，展示基础设置 / 模型 / 技能 / 工具 / 其它设置。
2. 头部操作（编辑 / 交接 / 删除）收敛进 `…` 更多操作菜单，复用列表页既有能力。
3. 「交接」从 Tab 栏移除，改为打开右侧抽屉承载现有岗位交接能力；保留 `?tab=handover` 深链。

全程无后端与 API 变更，未新增接口。

## 3. 代码改动点

| 文件 | 改动 |
|------|------|
| `app/frontend/src/components/agent-detail/BasicInfoTab.tsx` | 新增。只读信息卡组件：4 个分组 Section（基础设置 / 模型 / 技能 / 工具）+ 字段组件；tools/skills/api-keys 名称解析（`toolMap` / `skillMap` / `boundApiKey`）；Prompt 折叠查看；各区块空态引导 |
| `app/frontend/src/pages/AgentDetail.tsx` | 重写 Tab 结构（`basic/session/log/memo`，默认 basic）；头部徽标行末尾加 headless `Menu`（`…`）承载编辑/交接/删除；接入 `useAgentListData` 复用编辑与删除 mutation；新增交接 `Sheet`、删除 `ConfirmDialog`、Toast；`?tab=handover` 深链自动展开抽屉 |
| `app/frontend/src/components/agent-detail/hooks/useAgentDetail.ts` | 新增 `role`（roleId → role，兼容 `role-` 前缀）与 `tierLabel`（`agent.tier` 优先，回退角色 tier） |
| `app/frontend/src/components/agent-detail/index.ts` | 导出 `BasicInfoTab` |
| `docs/plan/AGENT_MG_UI_COMPLIANCE_PLAN.md` | §3 新增「用户第三轮诉求」（UI-36/37/38）、§4 新增 B6 批次、§5 拆解行、§7 风险、§8 备注 |
| `docs/requirement/REQ-0119_AGENT_DETAIL_BASIC_INFO_TAB.md` | 新建需求文件（全局编号 REQ-0119） |
| `docs/requirement/_INDEX.md` | 登记 REQ-0119，更新合计与下一个可用编号（REQ-0120） |
| `docs/feature/AGENT_BOT.md` | §1.2 核心交互补第 9 条详情页说明；需求追溯表新增 REQ-0119 |

## 4. 关键实现细节

### 4.1 只读信息卡分组

| 分组 | 展示内容 |
|------|----------|
| 基础设置 | 名称、角色 - 职级、岗位（`POSITION_OPTIONS` 中文）、创建时间、描述、能力集、Prompt（折叠查看，显示字数） |
| 模型 | 模型名称、渠道（provider 名）、API Key 名称、每日 Cost 额度（`extractDailyCostBudgetLimit`） |
| 技能 | 已绑定技能名标签，`defaultActiveSkillIds` 成员加「默认」徽标；空态引导去编辑 |
| 工具 | 已绑定工具名 + 描述 + 命名空间徽标（`getToolNamespaceDisplay(getToolNamespace(tool))`） |

id → 名称解析全部走列表页同 key 的查询（`tools` / `skills-all` / `api-keys`），缺失映射显示「已下线技能 / 已下线工具」，不暴露原始 id（延续 UI.md §5.1.1）。

### 4.2 复用列表页能力

- 编辑：`EditAgentModal`（本身已是 `ui/Sheet`），props 由 `useAgentListData` 提供的 models/tools/permissionSets/roles 填充。
- 删除：`ConfirmDialog`（danger）+ `deleteAgentMutation`，成功后 Toast 并 `navigate('/agents')`。
- 交接：`ui/Sheet` 包裹 `HandoverTab`（组件与导出保持不变）。

### 4.3 状态同步

编辑成功：`invalidateQueries(AGENT_DETAIL_QUERY_KEYS.detail(agentId))`；删除/交接由 `useAgentListData` 与 `HandoverTab` 内部的 invalidate 覆盖 `agents` / `agent-handovers`，详情页头部状态徽标随之刷新。

## 5. 验证

| 项 | 结果 |
|----|------|
| `npx tsc --noEmit` | 通过 |
| `npm run build` | 通过（仅既有 chunk 体积告警） |
| Vite dev 模块转换（3000 端口） | `AgentDetail.tsx` / `BasicInfoTab.tsx` / `useAgentDetail.ts` 均 200 |
| 人工点击回归（编辑/删除/交接/深链） | 待用户验证 |

## 6. 踩坑记录

1. **`npx tsc` 报 `agentService.ts(380,5) TS1136`**：本地工作区 `getAgentsPaginated` 尾部曾出现双逗号，复跑即恢复正常；与本次改动无关（该文件本次未修改）。
2. **dev server 端口**：`vite.config.ts` 配置为 3000，5173 上的进程返回 404，冒烟需用 `http://localhost:3000`。
3. **头部按钮堆叠**：初版放三个按钮导致右侧区域过高，按用户要求收敛为 `…` 菜单，与 `AgentCard` 的更多操作样式对齐。
5. **信息分组二次收敛**：初版把能力集/权限数/Prompt 单列「其它设置」卡，信息过薄且造成 5 卡布局空档；按反馈并入「基础设置」，并去掉无信息价值的权限数量（工具权限明细在编辑抽屉里维护）；状态字段也一并移除（启用/生命周期已由页面头部徽标表达，避免同一屏重复）。
4. **Tab 收敛后的深链兼容**：移除 handover Tab 后若旧链接仍带 `?tab=handover`，需在进入页时解析并自动打开抽屉，同时在切 Tab / 关闭抽屉时清理 query，避免 URL 与 UI 不一致。

## 7. 后续

- B6-7 人工点击回归（编辑保存、删除回列表、交接后徽标刷新、`?tab=handover` 深链）。
- 如需在详情页直接启停/认领，可后续并入 `…` 菜单（当前未包含）。
