# Development: REQ-0130_PROVIDER_UI_COMPLIANCE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0130](../requirement/REQ-0130_PROVIDER_UI_COMPLIANCE.md) |
| 所属 Feature | [Agent BOT Management](../feature/AGENT_BOT.md) |
| 所属 Plan | [MODEL_CHANNEL_PROVIDER_UI_COMPLIANCE_PLAN](../plan/MODEL_CHANNEL_PROVIDER_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-11-24 |
| 状态 | 已完成 |

## 2. 实现摘要

渠道管理页（`/providers`）整体语义化 + 组件复用 + 交互收敛：

- 全页硬编码浅色值（`gray-*`/`bg-white`/`bg-green-100 text-green-800`/`text-blue-600`/`text-amber-600`/`bg-yellow-50` 等）迁移为语义 token（`text-foreground`/`text-muted-foreground`/`bg-card`/`border-border`/`text-destructive`/`bg-muted`/`text-success`/`text-info`/`text-warning`/`bg-primary/10` 等），暗色主题可用。
- 标题 `text-2xl` → `text-xl font-semibold text-foreground`；表格 `w-full text-sm` + `border-b` 表头；图标间距 `mr-*`/`ml-*` → `gap`。
- 原生 `<input>/<button>/<select>` → `Button/Input/Select`；编辑抽屉复用 `ui/Sheet`；创建弹窗统一 headless `Dialog`；删除/启停复用 `ui/ConfirmDialog`。
- 全部 `useMutation` 补 `onError`（`errorMessage` 取业务错误 || 兜底）+ `onSuccess` toast（`useToast`/`Toast`）；列表补 `isError` 错误态 + 重试 + 空态引导。
- 名称可点击进编辑抽屉（`hover:text-primary`）；行内保留「启用/禁用」toggle + 「⋯更多」（`Menu` 承载编辑/删除）；删除二次确认；新增「创建时间」列（`toLocaleString('zh-CN')`）。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `pages/Providers.tsx` | 整体重构：语义色 + 组件替换 + toast/错误态 + 可点击标题 + 更多菜单 + 时间列 |

### 后端

无。

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 前端 `tsc --noEmit` 通过（0 错误）
- [x] 前端 `vite build` 通过（1457 modules）
- [x] `grep` 校验：`Providers.tsx` 无 `(text|bg|border)-(gray|white|red|green|blue|purple|amber|indigo|yellow)-*` 残留（品牌头像色 `#10a37f` 等 3 处保留于 `style`，属官方品牌标识）

## 5. 踩坑记录

- **`Input` 组件内置 `w-full`**：工具栏搜索框无法直接用宽度类覆盖，采用外层 `<div className="w-64">` 包裹实现固定宽度。
- **`Button` 的 `loading` 文案固定为「处理中…」**：创建/保存按钮统一用 `loading` prop，不再用自定义 pending 文案三元式，避免死代码与文案冲突。
- **`Sheet` 无 subtitle/tab 原生能力**：编辑抽屉的 provider 名称与「基础信息/支持模型」Tab 下放到 `children` 顶部，删除/保存放 `footer`。
- **`Menu` 更多菜单**：参照 `AgentCard.tsx` 的 `Menu/Transition` 范式，删除项 `text-destructive` + hover `bg-destructive/10`。

## 6. 关联 Fix

无。
