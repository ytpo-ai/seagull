# Requirement: REQ-0142_PROVIDER_UNBIND_PRESET_AND_MODEL_COUNT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0142 |
| 所属 Feature | [Model Channel（模型接入渠道与模型库）](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_UI_OPTIMIZATION_PLAN](../plan/MODEL_CHANNEL_UI_OPTIMIZATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-bdffe2ab-5d8a-40c4-9677-5cb1571018d1 |
| 状态 | draft |
| 创建日期 | 2026-11-25 |
| 最后更新 | 2026-11-25 |

## 2. 需求描述

### 2.1 背景

1. 渠道管理列表缺少「已绑定模型数」直观信息，需进入编辑抽屉才能看到模型数。
2. 官方预设渠道创建后无法解绑预设关联：若渠道被错误绑定到某官方预设（如「千问-按量付费」被绑到「阿里云百炼」），点击「同步最新模型」会持续导入错误预设的模型，且没有改绑/解绑入口。
3. 编辑抽屉「支持模型」Tab 中，预设同步提示文字与「同步最新模型」按钮挤在一起，布局不佳。

### 2.2 目标

1. 渠道列表页展示每个渠道已绑定的模型数。
2. 提供「解绑官方预设」能力：将官方渠道转为自定义渠道（保留已绑定模型），使其不再随官方渠道同步。
3. 修复同步提示文字与按钮的挤压布局。

### 2.3 验收条件

- [ ] 渠道列表新增「模型数」列，展示 `supportedModels` 数量
- [ ] 官方渠道编辑抽屉「支持模型」Tab 提供「解绑官方」按钮 + 二次确认
- [ ] 解绑后渠道 `presetKey` 清除、来源转为「自定义」、模型保留、「同步最新模型」入口消失
- [ ] 同步提示文字与按钮不再挤压，按钮有明确边界

## 3. 技术方案摘要

- 后端新增 `POST /providers/:id/unbind-preset`：对 `providers` 集合执行 `$unset { presetKey: 1 }`，渠道转为自定义。
- 前端 `providerService.unbindPreset()`；编辑抽屉「支持模型」Tab 增加「解绑官方」按钮 + `ConfirmDialog` 二次确认，成功后关闭抽屉并刷新。
- 列表以 `supportedModels.length` 展示「模型数」列；同步提示条文字 `flex-1 min-w-0`、按钮组 `shrink-0` 修复挤压。

### 影响范围

- **后端**：`apps/agents/src/modules/providers/providers.service.ts`、`providers.controller.ts`
- **前端**：`pages/Providers.tsx`、`services/providerService.ts`
- **数据库**：无集合/字段变更（仅运行时 `$unset presetKey`）
- **API**：新增 `POST /api/providers/:id/unbind-preset`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0142_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 解绑后模型列表保留，用户可通过「模型定义」多选手动管理；`type`/`baseUrl`/`endpoints` 不受影响。
- `presetKey` 为稀疏索引字段，`$unset` 移除后对应文档不再命中该索引，属预期。
