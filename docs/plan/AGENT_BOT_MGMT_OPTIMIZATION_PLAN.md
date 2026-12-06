# Plan: Seagull Bot 管理优化（不可删除 + 列表卡片 + 创建向导 + 详情页）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0285 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-449806c2-3f34-4964-b688-1b4db3ff8cac |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-12-01 |

## 2. 背景

Seagull Bot 管理（`/agents`）存在若干交互与数据一致性问题：seed 过程 base team 下的 4 个内置 Bot（Hr总监 / 个人助理 / 会议助理 / 系统助理）可被误删；列表页无刷新入口，且编辑后列表不主动刷新；卡片操作按钮冗余、信息（主人 / 模型渠道 / 工具技能）排版杂乱；创建 Bot 为单页长表单、无步骤引导；详情页暴露 api-key 字段、技能展示样式与工具不一致。需整体收敛与优化。

## 3. 目标

1. 内置（seed base team）4 个 Bot 不可删除：删除按钮正常显示，确认弹框提示「内置 Bot 不可删除」，后端同步拦截。
2. 列表页新增刷新按钮，编辑/创建/删除后列表主动刷新。
3. 卡片收敛：分配/认领按钮折叠进 footer `…` 菜单；聊天按钮简化为图标置于 footer `…` 前；footer 显示「项目 → 主人」；模型 / 工具 / 技能标签分行展示，专属助理被设为岗位/全局模版时显示对应标签。
4. 创建 Bot 拆分为「基础信息 / 模型设置 / 工具设置」三步，并优化各步交互。
5. 详情页隐藏 api-key 字段，技能以列表展示（skill name + 标签）。

## 4. 执行步骤

1. [ ] 后端：内置 Bot 不可删除（seed 标记 + 删除保护 + 迁移脚本）。
2. [ ] 前端：列表页与卡片重构（刷新按钮 + 编辑后主动刷新 + footer 折叠 + 主人 + 标签分行）。
3. [ ] 前端：创建 Bot 三步向导（基础信息 / 模型设置 / 工具设置）+ 各步交互优化。
4. [ ] 前端：详情页展示优化（隐藏 api-key + 技能列表）。
5. [ ] 测试 + lint/build/typecheck + 文档更新 + 提交。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0199 | 内置 Bot 不可删除（seed 标记 + 删除保护 + 前端确认弹框提示） | [链接](../requirement/REQ-0199_BUILTIN_BOT_SEED_PROTECT.md) | draft |
| REQ-0200 | Bot 列表页与卡片重构（刷新 + footer 折叠 + 主人 + 标签分行） | [链接](../requirement/REQ-0200_BOT_LIST_CARD_REFACTOR.md) | draft |
| REQ-0201 | 创建 Bot 三步向导 + 详情页展示优化（隐藏 api-key + 技能列表） | [链接](../requirement/REQ-0201_BOT_CREATE_WIZARD_DETAIL.md) | draft |
| REQ-0202 | Bot 创建/编辑弹窗优化（项目选择 + Tab 顺序 + 技能设置重构） | [链接](../requirement/REQ-0202_BOT_CREATE_EDIT_MODAL_OPT.md) | draft |
| REQ-0203 | Bot 卡片「克隆」（用当前 Bot 配置创建新 Bot） | [链接](../requirement/REQ-0203_BOT_CARD_CLONE.md) | done |
| REQ-0204 | Bot JSON 复制/导出 + 导入创建 | [链接](../requirement/REQ-0204_BOT_JSON_IMPORT_EXPORT.md) | done |

## 6. 关键影响点

- **后端**：`apps/agents`（`agent.schema.ts` / `agent.service.ts`）、`scripts/bootstrap/team-seed-loader.ts`、新增 `scripts/migrate/mark-seed-bots.ts`。
- **前端**：`pages/Agents.tsx`、`components/agents/{AgentCard,AgentListHeader,CreateAgentModal,EditAgentModal,types,utils}.tsx/ts`、`components/agent-detail/BasicInfoTab.tsx`、`types/index.ts`。
- **数据库**：`agent_bots` 新增 `seed` 字段。
- **API**：删除内置 Bot 返回 400（`内置 Bot 不可删除`）。
- **文档**：feature `AGENT_BOT.md`、requirement / development 文档。

## 7. 风险与依赖

- 存量实例的 4 个 base Bot 尚无 `seed` 标记，依赖迁移脚本回填（按 base 角色 roleId 幂等标记）。
- 「内部渠道」解析依赖 `Provider.supportedModels` 反查，未命中回退模型外部 `provider`。
- 「主人」语义按「认领（claim）该 Bot 的员工」解析；未认领时展示「未认领」。

## 8. 备注

- seed 角色 code：`human-resources-manager` / `human-exclusive-assistant` / `meeting-assistant` / `system-builtin-agent`。
- 模型选项展示口径：`{内部渠道}/{模型名}-{价格}`；内部渠道=渠道管理 Provider 名称，未绑定回退外部 provider。
