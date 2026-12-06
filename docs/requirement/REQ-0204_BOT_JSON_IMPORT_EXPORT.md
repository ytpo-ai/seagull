# Requirement: REQ-0204_BOT_JSON_IMPORT_EXPORT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0204 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_BOT_MGMT_OPTIMIZATION_PLAN](../plan/AGENT_BOT_MGMT_OPTIMIZATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | opencode |
| Agent Session | ses_db4802dc7ffeylFWvvBhaCMGH0 |
| 状态 | done |
| 创建日期 | 2026-12-06 |
| 最后更新 | 2026-12-07 |
| 最近更新 Agent | deepseek-flash / ses_db2ef2ec6ffev4oQtiJRvIFTPY |

## 2. 需求描述

### 2.1 背景

Bot 管理页目前只能通过「创建 Bot」三步向导手动填写，或通过卡片「克隆」在实例内派生新 Bot。缺少把 Bot 配置导出为 JSON、并在其他位置/环境通过 JSON 快速创建 Bot 的能力；手动重复填写角色、模型、工具、技能、Prompt 等配置效率低且易漏配。

### 2.2 目标

1. Bot 卡片「⋯」菜单提供「导出」操作：弹窗内提供「复制数据到剪贴板」与「下载json文件」。
2. 导出的 JSON 不包含渠道（Channel）、API Key、专属助理模版等敏感/环境相关字段，也不包含项目归属、personality / learningAbility / config。
3. Bot 创建弹窗拆分为「手动编辑（默认）」与「导入」两个 Tab。
4. 「导入」支持选择本地 Bot JSON 文件，或直接粘贴/编辑 JSON 文本创建 Bot。
5. 导入时校验 JSON 结构与必填字段，成功后复用现有创建接口；导出的技能以 slug 表达，导入时解析回目标环境的 skill id；未绑定渠道的 Bot 以停用状态创建。

### 2.3 验收条件

- [ ] 卡片「⋯」菜单出现「导出」菜单项（位于「克隆」下方）。
- [ ] 点击「复制」打开弹窗，包含配置预览、「复制数据到剪贴板」「下载json文件」两个操作。
- [ ] 导出 JSON 不含 `model.providerId`、`apiKeyId`、`assistantTemplateScope`、`assistantTemplatePosition`，以及 `id/_id/seed/lifecycleStatus/createdAt/updatedAt/salary/performanceScore/projectRole/position/projectId/personality/learningAbility/config`。
- [ ] 导出的 `skills` / `defaultActiveSkillIds` 使用 skill slug；导入时按 slug 解析为目标环境的 skill id（兼容旧版 id）。
- [ ] 导入时 `projectId` / `personality` / `learningAbility` / `config` 一律忽略，使用后端默认值。
- [ ] 导入创建时若未绑定渠道（`model.providerId`），强制 `isActive=false`。
- [ ] 创建弹窗默认打开「手动编辑」Tab，原有三步向导行为不变。
- [ ] 「导入」Tab 可选择 `.json` 文件或直接输入 JSON。
- [ ] 导入 JSON 缺少 `name` / `roleId` / `model` 必要字段、JSON 语法错误、角色不存在或层级不一致时，展示明确错误且不提交。
- [ ] 校验通过后复用 `POST /agents` 创建 Bot，成功后关闭弹窗并刷新列表。

## 3. 技术方案摘要

- 新增 `agent-json.ts`：采用**白名单**构造导出对象；提供下载/剪贴板工具；提供 `parseAgentJson` 导入解析与校验（同时校验角色存在性与 tier 一致性）。
- 新增 `ExportAgentModal.tsx`：复用 `ui/Modal`，展示 JSON 预览与两个导出操作。
- 新增 `ImportAgentPanel.tsx`：文件选择（`File.text()`）+ 文本编辑器 + 错误列表，校验通过后回调 `onCreate`。
- `CreateAgentModal.tsx`：新增 `mode: 'manual' | 'import'` Tab，手动模式保留原三步向导。
- `AgentCard.tsx` / `types.ts` / `Agents.tsx`：卡片菜单新增「复制」入口与导出弹窗状态。
- 单语言项目（无 i18n 框架），文案沿用现有中文内联风格。

### 影响范围

- **后端**：无（复用 `POST /agents`；后端本就忽略 `model.providerId`）。
- **前端**：`pages/Agents.tsx`、`components/agents/AgentCard.tsx`、`components/agents/types.ts`、`components/agents/CreateAgentModal.tsx`，新增 `agent-json.ts`、`ExportAgentModal.tsx`、`ImportAgentPanel.tsx`。
- **数据库**：无。
- **API**：无新增。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0204_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 2026-12-07 优化后：导出 JSON 不再保留 `projectId`（项目归属不跨环境复制），也不再包含 `personality` / `learningAbility` / `config`；导入时这些设置统一回到默认值（全局 Bot + 默认人格 / 学习能力 80 / 空 config）。
- 导入会自动忽略 `apiKeyId`、`assistantTemplate*` 等敏感字段；`model.providerId` 若在 JSON 中显式提供则保留，否则导入 Bot 强制 `isActive=false`。
- 导出的 `skills` / `defaultActiveSkillIds` 使用 skill slug；导入时按 slug 解析为目标环境 skill id，兼容旧版直接使用 id 的 JSON。目标环境不存在的技能会给出明确错误。
- 卡片菜单与弹窗文案统一为「导出」；弹窗内的「复制数据到剪贴板」保留剪贴板复制语义。
