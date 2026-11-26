# Plan: 渠道管理页面 UI 合规与列表能力优化（Provider）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0257 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | — |
| 优先级 | — |
| 创建日期 | 2026-11-24 |

## 背景

按 `docs/rules/UI.md` 对渠道管理页（`/providers`，模型接入渠道 Provider）逐条检测，发现该页虽功能骨架完整（增删改查、二次确认、抽屉/弹窗选型、react-query 查询层），但存在系统性违规：

1. **视觉一致性**：全页硬编码浅色值（`gray-*`/`bg-white`/`bg-green-100 text-green-800`/`text-blue-600`/`text-amber-600`/`bg-yellow-50` 等），未用项目语义 token，暗色主题整体失效；表格/标题/按钮样式与 §7 规范不符。
2. **组件复用**：主创建弹窗/编辑抽屉大面积裸写原生 `<input>/<button>/<select>`，弃用已存在的 `Button/Input/Select/Sheet`；编辑抽屉自造而非复用 `Sheet`。
3. **错误/状态缺失**：全部写操作 `useMutation` 仅 `onSuccess`、无 `onError`（提交失败静默）；列表仅 `isLoading`，无 `isError` 错误态/重试、无权限态。
4. **列表能力缺失**：无名称搜索、无排序、无分页（后端 `GET /providers` 返回全量、无分页/搜索/排序参数）。
5. **交互收敛不足**：名称不可点击进详情；删除藏在编辑抽屉底部；缺时间列；图标间距用 `mr-*` 而非 `gap`。

参照项目内已合规的 `pages/Skills.tsx`（`useToast` 错误反馈、`isError`+重试、语义色、`w-full text-sm` 表格、搜索/筛选/排序/分页、可点击标题）作为目标范式。

## 目标

1. 全页语义色/统一组件合规，暗色主题可用。
2. 全部写操作补齐错误反馈（toast），列表补齐 loading/empty/error 三态 + 重试。
3. 列表具备服务端搜索 / 状态筛选 / 排序 / 分页（对齐 Skills.tsx 全栈范式）。
4. 交互收敛：名称可点击进编辑抽屉，行内保留启停 toggle，编辑/删除折叠进「⋯更多」，删除二次确认，补创建时间列。

## 执行步骤

1. [ ] 后端：`GET /providers` 支持 `search/status/sort/order/page/pageSize`，有分页/搜索参数时返回 `{ items, total, page, pageSize, totalPages }`，无参数时保持返回数组（兼容 `useAgentDetail`）
2. [ ] 前端 service：`providerService.listPaged()` + `ProviderPagedResponse` 类型，保留 `list()` 兼容
3. [ ] 前端 `Providers.tsx`：语义色 token + 统一组件替换（`Button/Input/Select/Sheet`）+ 表格样式对齐 §7
4. [ ] 前端 `Providers.tsx`：全部 `useMutation` 补 `onError`/`onSuccess` toast；列表补 `isError` 错误态 + 重试
5. [ ] 前端 `Providers.tsx`：搜索框 + 状态筛选 + 排序 + 分页（服务端参数），名称可点击进抽屉，「⋯更多」菜单承载编辑/删除，补创建时间列
6. [ ] 验证（tsc/build/lint）+ 更新 `docs/feature/AGENT_MODEL_CHANNEL.md` 追溯表 + 提交

## 关键影响点

- **后端**：`apps/agents/src/modules/providers/providers.controller.ts`、`providers.service.ts`（`list` 增分页/搜索/排序，保持无参数时数组返回）
- **前端**：`services/providerService.ts`、`pages/Providers.tsx`
- **API**：`GET /api/providers` 增加查询参数（向后兼容：无参数仍返回数组）
- **数据**：无集合变更

## 风险与约束

- `useAgentDetail.ts` 复用 `providerService.list()`（无参数、期望数组），故后端必须保持「无参数返回数组」的兼容路径，前端 `list()` 保持不变
- 排序字段限定 `name/status/createdAt/updatedAt`（协议/模型数为派生字段，不做服务端排序）
- `pageSize` 上限 100（与 Skills 一致），搜索字段限定 `name/baseUrl`

---

## 需求拆解（§5）

| Requirement | 简述 | 状态 |
|-------------|------|------|
| [REQ-0130 渠道页 UI 合规重构](../requirement/REQ-0130_PROVIDER_UI_COMPLIANCE.md) | 语义色/统一组件/错误态/交互收敛/时间列 | draft |
| [REQ-0131 渠道列表分页搜索排序](../requirement/REQ-0131_PROVIDER_LIST_PAGING.md) | 后端 list 分页/搜索/排序 + 前端接分页 | draft |
