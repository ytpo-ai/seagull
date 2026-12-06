# Development: REQ-0138_PROVIDER_CREATE_WIZARD_PROTOCOL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0138](../requirement/REQ-0138_PROVIDER_CREATE_WIZARD_PROTOCOL.md) |
| 所属 Feature | [Model Channel（模型接入渠道与模型库）](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_UI_OPTIMIZATION_PLAN](../plan/MODEL_CHANNEL_UI_OPTIMIZATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-11-25 |
| 状态 | 已完成 |

## 2. 实现摘要

- 创建渠道由「官方预设 / 手动」双 Tab 重构为**三步向导**：①选择来源（「自定义渠道」置顶 + 官方预设网格）→ ②渠道编辑 → ③模型定义。
- 官方预设选择后**预填到同一份可编辑表单**（名称 + 协议端点 + 预选模型），均可修改；自定义则空白填写。保留 `presetKey`，编辑抽屉「同步最新模型」能力不变。
- 协议编辑移除「添加协议」二级弹层（`AddProtocolDialog`），改为 `ProtocolEndpointsEditor`：默认展开 3 个 wire 协议，每行 = 协议徽标 + URL 输入 + 「不支持」勾选；创建向导与编辑抽屉统一复用。
- 「不支持」语义 = 该协议不写入 `endpoints`（URL 输入禁用）；未勾选且填 URL 才进入提交的 `endpoints`。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `pages/Providers.tsx` | `ProviderCreateModal` 三步向导；新增 `ProtocolEndpointsEditor`（删除 `EndpointsEditor`/`AddProtocolDialog`）；`ProviderEditDrawer` 复用新协议编辑器 |
| `services/providerService.ts` | `CreateFromPresetDto` 增加 `endpoints?` / `supportedModels?` |

### 后端

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/modules/providers/dto/create-from-preset.dto.ts` | 增加可选 `endpoints` / `supportedModels` 字段 |
| `apps/agents/src/modules/providers/providers.controller.ts` | `createFromPreset` 优先使用 `dto.endpoints` / `dto.supportedModels`，缺省回退预设默认 |

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 前端 `tsc --noEmit` 通过（0 错误）
- [x] 前端 `npm run build` 通过
- [x] 后端 `build:agents` 本次改动文件无报错

## 5. 踩坑记录

- **`ProtocolEndpointsEditor` 用「key 是否存在」表达不支持状态**：`unsupported = !(protocol in value)`，勾选「不支持」即 `delete value[protocol]`，取消勾选即 `value[protocol] = ''`。这样创建态默认 3 个协议全部「未勾选 + 空 URL」、编辑态未配置的协议自动呈现为「不支持」，无需额外状态。
- **官方预设端点权威性**：预设路径提交时**始终**透传计算出的 `endpoints`（可能为 `{}`），避免 `??` 回退把用户「清空全部端点」的意图覆盖回预设默认；`type`/`baseUrl` 仍由 `preset.formats[0]`/`preset.baseUrl` 派生。
- **gemini 预设无 wire 协议**：其 `endpoints` 为空，3 个协议行均呈现「不支持」，`type` 仍为 `gemini`，属预期。

## 6. 关联 Fix

无。
