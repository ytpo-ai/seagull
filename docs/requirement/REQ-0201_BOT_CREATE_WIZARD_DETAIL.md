# Requirement: REQ-0201_BOT_CREATE_WIZARD_DETAIL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0201 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_BOT_MGMT_OPTIMIZATION_PLAN](../plan/AGENT_BOT_MGMT_OPTIMIZATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-449806c2-3f34-4964-b688-1b4db3ff8cac |
| 状态 | in-progress |
| 创建日期 | 2026-12-01 |
| 最后更新 | 2026-12-01 |

## 2. 需求描述

### 2.1 背景

创建 Bot 为单页长表单（基础信息 + 渠道 + 模型 + 密钥 + 工具混排），无步骤引导；角色能力集需手动输入；系统提示的模板导入始终展示；模型选项文案未体现「内部渠道/价格」；工具设置同时存在 provider 与 namespace 两个筛选。详情页模型区暴露 api-key 字段，技能以碎片化 chips 展示，与工具列表样式不一致。

### 2.2 目标

1. 创建 Bot 拆分为「基础信息 / 模型设置 / 工具设置」三步。
2. 基础信息：选择角色后自动回填角色能力集；能力集移到系统提示上方。
3. 系统提示：「从模版库导入」改为勾选项，默认不勾选，勾选后才显示模板表单。
4. 模型设置：模型选项以 `{内部渠道}/{模型名}-{价格}` 展示。
5. 工具设置：移除 provider 下拉，仅通过 namespace 筛选。
6. 详情页：模型区隐藏 api-key 字段；技能以列表展示（skill name + 标签），对齐工具模块。

### 2.3 验收条件

- [ ] 创建弹窗为三步向导，可前进/后退，最终提交创建。
- [ ] 选择角色后能力集自动填充（可编辑），能力集字段位于系统提示上方。
- [ ] 「从模版库导入」默认不勾选，勾选后才显示模板表单。
- [ ] 模型下拉选项文案为 `{内部渠道}/{模型名}-{价格}`。
- [ ] 工具设置仅剩 namespace 筛选（无 provider 下拉）。
- [ ] 详情页模型区不显示 api-key 字段。
- [ ] 详情页技能以列表展示，每项含 skill name + 标签。

## 3. 技术方案摘要

- `CreateAgentModal`：新增 step 状态（basic / model / tools），拆分表单区块，底部「上一步/下一步/创建」导航。
- `useAgentFormSync`：`syncRoleChange` 结果增 `capabilities`（角色能力集回填）。
- 系统提示模板导入：新增 `importFromTemplate` 布尔态，勾选后渲染 `PromptTemplateRefPicker`，默认关闭。
- 模型选项：构建 model id → 内部渠道名映射（`Provider.supportedModels` 反查），文案 `{channel}/{model.name}-{price}`，未命中回退外部 `provider`。
- `useAgentToolFilter` / 创建弹窗：移除 provider 下拉及 `toolProviderFilter` 使用。
- `BasicInfoTab`：移除 api-key `Field`；技能改为 `divide-y` 列表，展示 `skill.name` + `skill.tags`。

### 影响范围

- **前端**：`CreateAgentModal.tsx`、`EditAgentModal.tsx`（能力集/模板勾选对齐）、`hooks/useAgentFormSync.ts`、`hooks/useAgentToolFilter.ts`、`utils.ts`、`BasicInfoTab.tsx`、`types/index.ts`。
- **后端**：无。
- **数据库**：无。
- **API**：无新增（复用 `/providers/active` 解析渠道名）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0201_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 内部渠道解析：Provider 名称（`supportedModels` 反查），未绑定回退模型外部 `provider`。
