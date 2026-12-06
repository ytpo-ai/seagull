# Requirement: REQ-0202_BOT_CREATE_EDIT_MODAL_OPT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0202 |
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

创建 Bot 时无法直接指定所属项目；编辑抽屉 Tab 顺序为「模型 → 工具 → 技能 → 基础信息」，基础信息排最后且无法修改归属项目；技能设置同时存在「类别」与「绑定状态」两个下拉筛选，绑定/默认激活交互分散，操作不够直观。

### 2.2 目标

1. 创建 Bot 时可选所属项目。
2. 编辑抽屉 Tab 顺序改为「基本信息 → 模型设置 → 工具设置 → 技能设置」，默认打开「基本信息」。
3. 编辑「基本信息」中可修改归属项目（含解绑为全局）。
4. 工具设置确认已移除 provider 下拉（仅 namespace 筛选）。
5. 技能设置去掉「类别筛选」与「已绑定/未绑定筛选」，列表拆「已绑 / 待选」两个 Tab：
   - 「已绑」：每项含「解绑」+「选为默认/取消默认」按钮。
   - 「待选」：每项仅「绑定」按钮，仅加载「全局 + bot 所属项目」的 skill（过滤其他项目 skill），并展示所属项目/全局标签。

### 2.3 验收条件

- [ ] 创建弹窗「基础信息」含「所属项目」下拉（含「全局/无项目」），提交后 Bot 归属正确。
- [ ] 编辑抽屉 Tab 顺序为 基本信息 / 模型设置 / 工具设置 / 技能设置，默认基本信息。
- [ ] 编辑「基本信息」可修改所属项目（改绑/解绑），保存生效。
- [ ] 工具设置无 provider 下拉。
- [ ] 技能设置无类别/绑定筛选，拆「已绑 / 待选」两个 Tab，交互符合描述。
- [ ] 「待选」仅加载「全局 + bot 所属项目」的 skill，并展示所属项目/全局标签。

## 3. 技术方案摘要

- `CreateAgentModal`：新增 `projectId` 状态 + 「所属项目」下拉，提交透传 `projectId`；复用 `projectService.getProjects`。
- `EditAgentModal`：Tab 类型改为 `'basic' | 'model' | 'tools' | 'skills'`，默认 `basic`；重排 Tab 按钮；新增 `projectId` 状态 + 「所属项目」下拉，保存透传 `projectId`（空串解绑）。
- 技能设置：移除 `skillCategoryFilter` / `skillBindFilter` / `skillCategories`，新增 `skillTab: 'bound' | 'unbound'`；列表按 `selectedSkillIds` 分「已绑 / 待选」，按钮交互改造；「待选」按 `skill.projectId` 过滤（仅全局 + bot 所属项目），并展示所属项目/全局标签。

### 影响范围

- **前端**：`CreateAgentModal.tsx`、`EditAgentModal.tsx`。
- **后端**：无（create/update 已支持 `projectId`）。
- **数据库**：无。
- **API**：无新增。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0202_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 项目改绑受后端独占约束（已绑定 A 项目时直接改绑 B 会报错，需先解绑为全局）。
- 技能「选为默认」仅对已绑技能生效（`defaultActiveSkillIds ⊆ skills`）。
