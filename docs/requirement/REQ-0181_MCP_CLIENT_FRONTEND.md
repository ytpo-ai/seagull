# Requirement: REQ-0181_MCP_CLIENT_FRONTEND

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0181 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [MCP_TOOL_CLIENT_PLAN](../plan/MCP_TOOL_CLIENT_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-e9bdedcc-6ab9-4766-9f99-a9866857fc92 |
| 状态 | done |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-11-29 |

## 2. 需求描述

### 2.1 背景

用户期望像 DSH 等 harness 一样，在 Seagull 管理台直接配置外部 MCP server，一键接入外部工具并绑定到 agent，无需写代码。本需求落地「MCP 工具配置页」，依赖 REQ-0180 的后端连接层与发现/CRUD 接口。

### 2.2 目标

1. 新增 MCP 工具配置页面：MCP server 列表 + 增删改查。
2. server 配置表单支持三传输（Streamable HTTP / SSE / stdio）+ 鉴权配置。
3. 一键连接测试 + 工具发现/刷新，预览 `mcp.<server>.<tool>` 动态工具。
4. 将动态工具绑定到 agent（`agent.tools` 纳入 `mcp.*`）。

### 2.3 验收条件

- [ ] 在工具管理页 `/tools` 新增「MCP 工具」Tab（原「工具」Tab 改名「内部工具」），server 列表展示 `name` + transport + 状态 + 工具数 + 启用开关。
- [ ] server 配置表单：transport（Streamable HTTP / SSE / stdio）、URL（或 command+args+env）、鉴权 header（Authorization 等）、名称；提交按钮 pending 禁用 + 错误反馈。
- [ ] 鉴权凭证不回显明文（编辑时留空 = 不修改），保存时提示已加密存储。
- [ ] 连接测试 + 工具刷新：展示 `mcp.<server>.<tool>` 工具预览（name/description），空态/错误态给出引导与重试。
- [ ] 绑定 agent：选择 agent 后写入 `agent.tools`，工具管理页/Agent 编辑页可看到 `mcp.*` 动态工具（显示 `name`，不显示原始 id）。
- [ ] 列表分页/搜索/筛选；四态（加载/空/错误/权限）覆盖；破坏性操作（删除 server）二次确认。

## 3. 技术方案摘要

- 在 `frontend/src/pages/Tools.tsx` 新增「MCP 工具」Tab（`McpTab` 组件），原「工具」Tab 改名「内部工具」；接口层 `frontend/src/services/mcpService.ts`（useQuery 读 / useMutation 写 + 失效刷新）。
- UI 描述见 [docs/product/ui/MCP_TOOL_CLIENT.md](../product/ui/MCP_TOOL_CLIENT.md)。
- 通用视觉/交互遵循 `docs/rules/UI.md`（权威）与 `docs/guide/FRONTEND_GUIDELINE.md`。

### 影响范围

- **后端**：无（复用 REQ-0180 提供的接口）。
- **前端**：`Tools.tsx` 新增「MCP 工具」Tab（原「工具」Tab 改名「内部工具」）+ `mcpService.ts`；工具管理页/Agent 编辑页展示 `mcp.*` 动态工具（不新增侧边栏入口）。
- **数据库**：无新增（复用 REQ-0180 的存储模型）。
- **API**：复用 REQ-0180 的 MCP server CRUD / 发现 / 刷新接口。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0181_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0180（后端连接层 + 接口）先行或并行。
- UI 文档（产品层）：[docs/product/ui/MCP_TOOL_CLIENT.md](../product/ui/MCP_TOOL_CLIENT.md)。
- 「调用日志」Tab 迁出到「数据状态」新页面不在本需求范围（后续处理，先不做）。
