# Requirement: REQ-0130_PROVIDER_UI_COMPLIANCE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0130 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_PROVIDER_UI_COMPLIANCE_PLAN](../plan/MODEL_CHANNEL_PROVIDER_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-24 |
| 最后更新 | 2026-11-24 |

## 2. 需求描述

### 2.1 背景

渠道管理页（`/providers`）经 `docs/rules/UI.md` 检测，存在全页硬编码色值（暗色失效）、弃用统一组件（裸写原生 `<input>/<button>/<select>`、自造抽屉）、写操作 `useMutation` 无 `onError`（失败静默）、列表缺错误态/权限态、名称不可点击进详情、删除入口过深、缺时间列、图标间距用 `mr-*` 等问题。

### 2.2 目标

1. 全页语义色 token + 统一组件（`Button/Input/Select/Badge/Sheet/ConfirmDialog`），暗色主题可用
2. 全部写操作补齐 `onError`/`onSuccess` toast 反馈；列表补齐 loading/empty/error 三态 + 重试
3. 交互收敛：名称可点击进编辑抽屉，「⋯更多」菜单承载编辑/删除，行内仅保留启停 toggle，补创建时间列

### 2.3 验收条件

- [ ] 页面不再出现 `text-gray-*`/`bg-white`/`bg-green-100 text-green-800` 等硬编码浅色值，改用语义 token（`text-foreground`/`text-muted-foreground`/`bg-card`/`border-border`/`text-destructive`/`bg-muted`）
- [ ] 创建弹窗/编辑抽屉复用 `Button/Input/Select`，编辑抽屉复用 `Sheet`
- [ ] 标题 `text-xl font-semibold text-foreground`，表格 `w-full text-sm` + `border-b` 表头
- [ ] 全部 `useMutation` 有 `onError`（`showToast('error', 业务错误||兜底)`）与 `onSuccess` 成功提示
- [ ] 列表 `isError` 时展示错误信息 + 重试按钮；`isLoading` 展示加载态；空态保留引导文案
- [ ] 渠道名称可点击打开编辑抽屉（`hover:text-primary`）
- [ ] 行内操作 ≤ 3：启停 toggle + 「⋯更多」（编辑/删除）；删除二次确认
- [ ] 列表新增「创建时间」列（`createdAt` 本地化格式化）
- [ ] 图标与文字间距用 `gap`，无 `mr-*`/`ml-*` 单独撑间距

## 3. 技术方案摘要

- 前端 `pages/Providers.tsx`：全面语义化 + 组件替换，参照 `pages/Skills.tsx` 的 `useToast`/`isError`/表格范式与 `components/agents/AgentCard.tsx` 的 `Menu`「⋯更多」范式
- 编辑抽屉由自造 `fixed` 抽屉改为复用 `components/ui/Sheet.tsx`；创建弹窗结构对齐 `ConfirmDialog` 的 Dialog 范式

### 影响范围

- **后端**：无
- **前端**：`pages/Providers.tsx`
- **数据库**：无
- **API**：无新增

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0130_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 品牌头像色（`#10a37f` 等）为官方品牌标识，可保留在 `style` 内；其旁的 `bg-*-100 text-*-800` 徽标必须改语义
- 状态/协议徽标复用 `Badge` 组件的 `success/warning/info/neutral` 变体
