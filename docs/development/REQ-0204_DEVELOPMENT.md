# Development: REQ-0204_BOT_JSON_IMPORT_EXPORT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0204 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_BOT_MGMT_OPTIMIZATION_PLAN](../plan/AGENT_BOT_MGMT_OPTIMIZATION_PLAN.md) |
| Agent Name | opencode |
| Agent Session | ses_db4802dc7ffeylFWvvBhaCMGH0 |
| 创建日期 | 2026-12-06 |
| 最近更新 Agent | deepseek-flash / ses_db2ef2ec6ffev4oQtiJRvIFTPY（2026-12-07） |

## 2. 实现摘要

实现 Bot 配置「复制/导出」与创建弹窗「导入」两个能力，复用现有 `POST /agents`，无后端改动。

### 2.1 代码改动点

| 文件 | 改动 |
|------|------|
| `app/frontend/src/components/agents/agent-json.ts`（新增） | 白名单导出构造、JSON 文本/文件名、剪贴板复制、文件下载、导入解析与校验、角色/tier 一致性校验。 |
| `app/frontend/src/components/agents/ExportAgentModal.tsx`（新增） | 复制弹窗：JSON 预览 +「复制数据到剪贴板」+「下载json文件」。 |
| `app/frontend/src/components/agents/ImportAgentPanel.tsx`（新增） | 导入面板：选择 `.json` 文件 / 粘贴文本、错误列表、导入并创建。 |
| `app/frontend/src/components/agents/CreateAgentModal.tsx` | 新增「手动编辑 / 导入」Tab，手动模式保留原三步向导。 |
| `app/frontend/src/components/agents/AgentCard.tsx` | 「⋯」菜单新增「复制」菜单项（`ClipboardDocumentIcon`）。 |
| `app/frontend/src/components/agents/types.ts` | `AgentCardProps` 新增 `onExport`。 |
| `app/frontend/src/pages/Agents.tsx` | 新增 `exportAgent` 状态、卡片 `onExport` 回调、渲染 `ExportAgentModal`。 |
| `app/frontend/src/components/agents/index.ts` | 导出新增组件与工具函数。 |

### 2.2 导出字段策略（白名单）

- 保留：`name`、`roleId`、`tier`、`model`（仅 `id/name/provider/model/maxTokens/temperature/topP/reasoning`）、`capabilities`、`systemPrompt`、`promptTemplateRef`、`isActive`、`tools`、`skills`（slug）、`defaultActiveSkillIds`（slug）、`permissions`。
- 排除：`id`、`_id`、`seed`、`lifecycleStatus`、`createdAt`、`updatedAt`、`salary`、`performanceScore`、`projectRole`、`position`、`assistantTemplatePosition`、`assistantTemplateScope`、`apiKeyId`、`model.providerId`（渠道）、`projectId`、`personality`、`learningAbility`、`config`。

### 2.3 导入校验

- JSON 语法、根节点必须为对象。
- 必填：`name`、`roleId`、`model`（`id/name/provider/model`）。
- 类型：数组字段为字符串数组；`isActive` 布尔；`promptTemplateRef.scene/role` 非空。
- 枚举：`tier ∈ core_kernel/manager/executor/intern`；与角色默认层级不一致时提示（与后端校验对齐）。
- 角色存在性：基于 `businessRoles` 校验 `roleId`。
- 敏感字段自动忽略，不进入创建 payload；`projectId` / `personality` / `learningAbility` / `config` 一律忽略，使用后端默认值。
- `skills` / `defaultActiveSkillIds` 以 slug 或 id 输入，按目标环境技能列表解析为 skill id；未知技能给出明确错误。

### 2.4 2026-12-07 优化

| 文件 | 改动 |
|------|------|
| `agent-json.ts` | 导出 `skills` / `defaultActiveSkillIds` 映射为 slug；导出移除 `projectId/personality/learningAbility/config`；导入解析 `model.providerId`，无渠道时强制 `isActive=false`；导入忽略上述默认值字段并把 slug 解析回 skill id。 |
| `ExportAgentModal.tsx` | 通过 `skills-all` 查询构建 skill id → slug 映射；标题改为「导出」；技能列表加载期间禁用导出并提示。 |
| `ImportAgentPanel.tsx` | 加载 `skills-all` 用于 slug 解析；技能加载期间禁用提交；补充默认值/停用状态说明。 |
| `AgentCard.tsx` | 卡片菜单「复制」改为「导出」，图标改为下载图标。 |

## 3. 验证

- [x] 前端 `npm run build`（`tsc && vite build`）通过，无类型错误。
- [x] 2026-12-07 优化后重新执行 `npx tsc --noEmit` 与 `npm run build` 通过。
- [x] 使用临时 tsx 脚本验证导出 slug / 默认值剔除 / 无渠道 `isActive=false` / slug→id 解析，全部通过（脚本已删除）。
- [ ] Playwright E2E（项目当前未覆盖该交互用例）。

## 4. 备注

- 导出/导入均为纯前端能力；创建仍走 `createAgentMutation` → `POST /agents`。
- 后端 `createAgent` 本就会剔除 `model.providerId` 并校验 tier；前端提前校验以提供更友好的错误提示。
- 无 i18n 框架，文案与现有 Bot 管理页面一致使用中文。
