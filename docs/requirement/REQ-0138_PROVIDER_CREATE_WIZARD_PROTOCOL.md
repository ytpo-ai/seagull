# Requirement: REQ-0138_PROVIDER_CREATE_WIZARD_PROTOCOL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0138 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_UI_OPTIMIZATION_PLAN](../plan/MODEL_CHANNEL_UI_OPTIMIZATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-25 |
| 最后更新 | 2026-11-25 |

## 2. 需求描述

### 2.1 背景

渠道创建当前为「从官方预设创建 / 手动创建」两个 Tab：

- 官方预设模式仅支持选预设 + 填 Key，名称/端点/模型不可编辑；
- 手动模式才支持端点配置，且协议编辑靠 `EndpointsEditor` + `AddProtocolDialog`（二级弹层）逐个「添加协议」，未配置的协议被折叠隐藏；
- 编辑抽屉的「基础信息」Tab 复用同一 `EndpointsEditor`，交互不一致。

### 2.2 目标

1. 创建渠道改为**三步向导**：
   - 第 1 步「选择来源」：「自定义渠道」置顶，下方为官方预设列表（网格）；
   - 第 2 步「渠道编辑」：渠道名称 + 协议 Endpoints + API Key；
   - 第 3 步「模型定义」：模型多选。
2. 官方预设选择后**预填到同一份可编辑表单**（名称 + 端点，均可改），自定义则空白填写。
3. 协议编辑**移除二级弹层**：默认展开 3 个 wire 协议（`anthropic-messages` / `openai-responses` / `chat-completions`），每行 = 协议徽标 + URL 输入 + 「不支持」勾选；创建向导与编辑抽屉统一使用同一组件。

### 2.3 验收条件

- [ ] 创建弹窗为三步向导，可前进/后退，第 1 步「自定义渠道」在最上、官方预设列表在下
- [ ] 选择官方预设后进入第 2 步，名称/端点已预填且可编辑；选择「自定义渠道」则为空表单
- [ ] 协议编辑区默认展示 3 个协议行，无「添加协议」二级弹层；每行含 URL 输入与「不支持」勾选
- [ ] 勾选「不支持」后该协议 URL 输入禁用且提交时不出现在 `endpoints`
- [ ] 编辑抽屉「基础信息」Tab 使用同一协议编辑器（同样 3 协议展开 + 不支持勾选）
- [ ] 官方预设创建写入 `presetKey`，编辑后的 `endpoints`/`supportedModels` 正确落库；自定义创建行为不变

## 3. 技术方案摘要

- 前端 `pages/Providers.tsx`：
  - 重构 `ProviderCreateModal` 为三步向导（`step: 'source' | 'edit' | 'models'`）
  - 新增 `ProtocolEndpointsEditor`（内部状态 `Record<WireProtocol, { baseUrl, unsupported }>`），替换 `EndpointsEditor` + `AddProtocolDialog`；提交时转换为 `Record<WireProtocol, { baseUrl }>`
  - `ProviderEditDrawer` 复用 `ProtocolEndpointsEditor`
- 前端 `services/providerService.ts`：`CreateFromPresetDto` 增 `endpoints?` / `supportedModels?`
- 后端 `providers.controller.ts` + `dto/create-from-preset.dto.ts`：`createFromPreset` 透传 `endpoints`/`supportedModels`（优先于预设默认值）

### 影响范围

- **后端**：`apps/agents/src/modules/providers/providers.controller.ts`、`dto/create-from-preset.dto.ts`
- **前端**：`pages/Providers.tsx`、`services/providerService.ts`
- **数据库**：无集合变更
- **API**：`POST /api/providers/from-preset` 增可选 `endpoints`/`supportedModels`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0138_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- `type`/`baseUrl` 仍由 `preset.formats[0]` 与 `preset.baseUrl` 派生（官方渠道 adapter 固定），仅端点/模型可编辑
- `gemini` 预设无 wire 协议端点，协议编辑器展示 3 个协议为空/不支持，属预期
