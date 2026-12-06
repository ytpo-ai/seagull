# Requirement: REQ-0047_FRONTEND

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-005 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_ARCHITECTURE_REFACTOR_PLAN](../plan/MODEL_CHANNEL_ARCHITECTURE_REFACTOR_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-12 |
| 最后更新 | 2026-11-12 |

## 2. 需求描述

### 2.1 背景

后端引入渠道（Provider）实体后，前端需要对应的管理界面。同时 Agent 配置中的 provider 字段从字符串枚举改为渠道选择器。

### 2.2 目标

1. 新增渠道管理页面（列表、创建、编辑、启停、删除、连通性测试）
2. 调整模型管理页面（适配 DB 实体、显示关联渠道）
3. Agent 创建/编辑表单中"模型提供商"改为"渠道选择器"，改为按 providerId 提交

### 2.3 验收条件

- [ ] **渠道列表页**：卡片/表格展示，显示名称、类型、状态、支持模型数、API Key 脱敏
- [ ] **创建渠道**：支持"从官方预设创建"（选择预设 → 填入 API Key → 一键开通）和"手动创建"（填写所有字段）
- [ ] **编辑渠道**：可修改名称、API Key、baseUrl、支持的模型（多选）
- [ ] **启停渠道**：active ↔ disabled 切换
- [ ] **连通性测试**：渠道详情中点击测试按钮，显示测试结果
- [ ] **模型管理页**：正确显示从 DB 加载的模型数据，展示关联渠道数
- [ ] **Agent 模型配置**：provider 下拉框改为"渠道选择器"，搜索/筛选渠道，提交时写入 providerId
- [ ] **Agent 详情页**：显示当前使用的渠道名称
- [ ] 前端类型定义 `AIModel.provider` 同步改为 `providerId`

## 3. 技术方案摘要

### 新增页面路由

```
/agents/providers          → 渠道列表页
/agents/providers/new      → 创建渠道（预设选择 or 手动）
/agents/providers/:id      → 渠道详情/编辑
```

### 渠道列表页 (`src/pages/providers/`)

- 卡片/表格形式展示渠道，每个渠道显示：
  - 名称、类型标签（OpenAI-compatible / Anthropic / Gemini）
  - 状态标签（active 绿色 / disabled 灰色）
  - 支持的模型数量
  - API Key 脱敏（如 `sk-***abcd`）
  - 预设标记（如"OpenAI 官方"）
- 操作：编辑、启停、测试、删除（确认弹窗）
- 新建按钮 → 跳转创建页

### 创建渠道页

两种模式：
1. **从预设创建**（默认）：
   - 展示官方预设列表（带 logo/名称）
   - 用户选择一个预设 → 填写 API Key → 预览支持的模型列表 → 确认创建
2. **手动创建**：
   - 名称、类型（下拉）、baseUrl、API Key、支持模型（多选）

### 渠道详情/编辑页

- 显示渠道信息：名称、类型、baseUrl、API Key（可重新输入）、支持的模型（多选）
- 连通性测试按钮：选择模型 → 点击测试 → 显示结果
- 启停开关

### Agent 模型配置改造

在 Agent 创建/编辑弹窗的"模型设置"步骤中：
- 原来 `provider` 下拉框（openai/anthropic/...）→ 改为 `渠道选择器`
- 渠道选择器：下拉搜索，显示渠道名称 + 类型标签 + 状态
- 选择渠道后，模型列表按 `selectedProvider.supportedModels` 过滤
- 提交时，`agent.model.provider` 改为 `agent.model.providerId`

### 前端服务层

```typescript
// src/services/providerService.ts（新建）
class ProviderService {
  list(): Promise<Provider[]>;
  get(id: string): Promise<Provider>;
  create(dto: CreateProviderDto): Promise<Provider>;
  createFromPreset(dto: CreateFromPresetDto): Promise<Provider>;
  update(id: string, dto: UpdateProviderDto): Promise<Provider>;
  disable(id: string): Promise<void>;
  enable(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  getPresets(): Promise<OfficialPreset[]>;
  test(id: string, dto: TestProviderDto): Promise<TestResult>;
}
```

### 影响范围

- **后端**：无
- **前端**：
  - `src/pages/providers/`（新建渠道管理页面组）
  - `src/services/providerService.ts`（新建）
  - `src/services/modelService.ts`（适配）
  - `src/types/index.ts`（AIModel + Provider 类型）
  - Agent 创建/编辑表单组件（模型选择部分改造）
  - Agent 详情页（显示渠道名称）
  - 路由配置（新增 provider 路由）
  - 导航/菜单（可能需新增入口）
- **数据库**：无
- **API**：新增 `/api/providers/*` 调用

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0047_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|------|------|
| — | — | — |

## 5. 备注

- 导航入口建议放在"智能体管理"分组下，新增"渠道管理"菜单项
- 渠道选择器需处理"渠道不可用（disabled）"时 Agent 的状态提示
- 与现有 `modelService.ts` 的接口变更需保持向后兼容过渡期
- UI 组件建议复用 shadcn/ui 风格（与现有一致）
