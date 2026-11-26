# Plan: 模型管理页与渠道管理页 UI 优化

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0260 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | — |
| 优先级 | — |
| 创建日期 | 2026-11-25 |

## 背景

用户反馈模型管理页（`/models`）与渠道管理页（`/providers`）存在若干交互/一致性问题：

1. 模型管理页筛选区：`SearchableSelect` 下拉被后续 DOM（搜索框/卡片）覆盖；搜索框过宽且位于筛选之后；「渠道」筛选过窄导致列表项展示不全。
2. 模型卡片右上角「提供商」标签与卡片内「外部渠道」字段重复。
3. 渠道创建流程为「官方预设 / 手动」两个 Tab，官方预设信息只读、不可编辑；协议编辑靠「添加协议」二级弹层逐个配置。
4. 模型定义步骤中「模型系列 / 模型渠道」两个筛选互相独立，无法联动。
5. 渠道页「已接入模型」计数（各渠道 `supportedModels` 长度求和，含重复）与模型页「共 N 个模型」（`search?accessed=true` 去重）口径不一致。

## 目标

1. 模型管理页：搜索框前置且变窄、`渠道` 筛选加宽、修复下拉被覆盖层级、卡片去重标签。
2. 渠道创建改为「三步向导」（选择来源 → 渠道编辑 → 模型定义），官方预设预填到可编辑表单；协议编辑改为「3 协议默认展开 + URL + 不支持勾选」，创建与编辑抽屉统一。
3. 模型定义「系列 → 渠道」联动筛选。
4. 「已接入模型」计数与模型页对齐（同一数据源去重）。

## 执行步骤

1. [ ] 后端：`GET /model-management/providers` 支持 `family` 过滤（模型定义联动筛选的数据源）
2. [ ] 后端：`POST /providers/from-preset` 透传编辑后的 `endpoints` / `supportedModels`（官方预设可编辑落库）
3. [ ] 前端：`SearchableSelect` 下拉层级 `z-20 → z-50`
4. [ ] 前端：`Models.tsx` 筛选区重构（搜索框前置变窄 + 渠道加宽 + 移除 transform 动画） + 卡片去提供商标签
5. [ ] 前端：`Providers.tsx` 创建三步向导 + 协议编辑器重构（3 协议展开 + 不支持勾选，创建/抽屉统一）+ 联动筛选 + 计数修正
6. [ ] 前端：`modelService.ts` / `providerService.ts` 类型与参数更新
7. [ ] 验证（tsc / build / lint）+ 更新 feature 追溯表 + 提交

## 关键影响点

- **后端**：`apps/agents/src/modules/models/model-management.controller.ts` / `model-management.service.ts`（`listProviders` 增 `family`）、`apps/agents/src/modules/providers/providers.controller.ts` + `dto/create-from-preset.dto.ts`（透传编辑结果）
- **前端**：`components/ui/SearchableSelect.tsx`、`pages/Models.tsx`、`pages/Providers.tsx`、`services/modelService.ts`、`services/providerService.ts`
- **API**：`GET /api/model-management/providers` 增 `family` 参数（向后兼容）；`POST /api/providers/from-preset` 增可选 `endpoints`/`supportedModels`
- **数据**：无集合变更

## 风险与约束

- 官方预设创建仍写入 `presetKey`（保留编辑抽屉「同步最新模型」能力），但端点/模型以用户手动编辑结果为准
- `gemini` 预设无 wire 协议端点（仅出站），协议编辑器对其展示 3 个 wire 协议为空/不支持，属预期；`type` 仍由 `preset.formats[0]` 派生
- 协议编辑器「不支持」语义 = 该协议不写入 `endpoints`（URL 输入禁用），不新增后端字段

---

## 需求拆解（§5）

| Requirement | 简述 | 状态 |
|-------------|------|------|
| [REQ-0137 模型管理页 UI 优化](../requirement/REQ-0137_MODEL_PAGE_UI_OPTIMIZATION.md) | 筛选层级/搜索框位置/渠道加宽/卡片去标签 | draft |
| [REQ-0138 渠道创建三步向导与协议编辑重构](../requirement/REQ-0138_PROVIDER_CREATE_WIZARD_PROTOCOL.md) | 三步向导 + 3 协议展开编辑器 + 官方可编辑 | draft |
| [REQ-0139 模型系列渠道联动与已接入计数对齐](../requirement/REQ-0139_FAMILY_PROVIDER_LINK_AND_COUNT.md) | 系列→渠道联动 + 已接入模型去重计数 | draft |
| [REQ-0142 渠道解绑官方预设与模型数展示](../requirement/REQ-0142_PROVIDER_UNBIND_PRESET_AND_MODEL_COUNT.md) | 列表模型数列 + 解绑官方预设 + 布局修复 | draft |
