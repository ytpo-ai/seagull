# Development: REQ-0142_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0142_DEVELOPMENT |
| 关联 Requirement | [REQ-0142](../requirement/REQ-0142_PROVIDER_UNBIND_PRESET_AND_MODEL_COUNT.md) |
| 所属 Feature | [Model Channel（模型接入渠道与模型库）](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_UI_OPTIMIZATION_PLAN](../plan/MODEL_CHANNEL_UI_OPTIMIZATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-bdffe2ab-5d8a-40c4-9677-5cb1571018d1 |
| 开发日期 | 2026-11-25 |
| 状态 | 已完成 |

## 2. 实现摘要

- 渠道列表新增「模型数」列（`supportedModels.length`），位于「支持协议」与「来源」之间。
- 新增「解绑官方预设」能力：后端 `POST /providers/:id/unbind-preset` 用 `$unset { presetKey }` 清除预设关联；前端编辑抽屉「支持模型」Tab 增加「解绑官方」按钮 + `ConfirmDialog` 二次确认，成功后关闭抽屉并刷新。
- 修复同步提示文字与按钮挤压：提示条改为 `flex items-center gap-3`，文字 `flex-1 min-w-0 leading-relaxed`，按钮组 `shrink-0`。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/modules/providers/providers.service.ts` | 新增 `unbindPreset(id)`：`$unset { presetKey }` 后返回脱敏渠道 |
| `apps/agents/src/modules/providers/providers.controller.ts` | 新增 `POST :id/unbind-preset` 端点 |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `services/providerService.ts` | 新增 `unbindPreset(id)` |
| `pages/Providers.tsx` | 列表新增「模型数」列；编辑抽屉新增 `unbindMutation` + `unbindOpen` 状态 + 「解绑官方」按钮 + `ConfirmDialog`；同步提示条布局修复 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 无 | `presetKey` 通过 `$unset` 运行时移除，无 schema 变更 |

## 4. 验证结果

- [x] 前端 `tsc --noEmit` 通过（0 错误）
- [x] 前端 `npm run build`（tsc + vite build）通过
- [x] 后端 `build:agents` 通过

## 5. 踩坑记录

- **解绑语义**：解绑仅 `$unset presetKey`，不删除 `supportedModels`，渠道转为「自定义」后模型仍在；「同步最新模型」按钮由 `provider.presetKey` 条件渲染，解绑后自然消失。
- **抽屉返回 Fragment**：`ProviderEditDrawer` 原返回单个 `<Sheet>`，为同时渲染 `ConfirmDialog` 需用 `<>` 包裹 `<Sheet>` 与 `<ConfirmDialog>`，两者均为 Headless `Dialog`（`z-50`），互不冲突。
- **挤压修复**：根因是文字 `<p>` 无宽度约束、按钮被 `justify-between` 挤压；改为文字 `flex-1 min-w-0` + 按钮组 `shrink-0` 后按钮有稳定边界。

## 6. 关联 Fix

无。
