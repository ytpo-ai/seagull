# MCP 工具配置（MCP Tool Client）UI 描述 — Seagull

> 关联产品文档：`docs/feature/AGENT_TOOL.md`（product 层 `docs/product/AGENT_TOOL.md` 待建）
> 状态：⚠️ 待确认
> 通用规则：`docs/rules/UI.md`（权威）· `docs/guide/FRONTEND_GUIDELINE.md`

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | MCP_TOOL_CLIENT（文件名即标识） |
| 关联 Plan / Requirement | [PLAN-0279](../../plan/MCP_TOOL_CLIENT_PLAN.md) · [REQ-0181](../../requirement/REQ-0181_MCP_CLIENT_FRONTEND.md) |
| Agent Name | dsh |
| Agent Session | session-e9bdedcc-6ab9-4766-9f99-a9866857fc92 |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-11-29 |

## 1. 背景与目标

Seagull 管理台「工具管理页」的「MCP 工具」Tab 是管理员接入外部 MCP server 的统一入口：配置 server（URL/命令/鉴权）→ 测试连接 → 发现外部工具（`tools/list`）→ 绑定到 agent，让外部系统能力无需写代码即可被 Agent 调用。目标替代现有 composio 代码接入（slack/gmail/serp）。

## 2. 页面定位与入口

| 项 | 值 |
|---|---|
| 路由 | `/tools`（工具管理页）「MCP 工具」Tab |
| 菜单位置 | 侧边栏「智能体管理」→「Tools」（复用现有工具管理页，不新增侧边栏项） |
| 页面类型 | Tab 承载：server 列表 + 抽屉表单（server 配置）+ 工具预览/绑定 |
| 权限 | 管理员（与 Tools 工具管理页同权；鉴权由网关 + 全局守卫承担） |

## 3. 页面结构（自上而下）

### 3.1 Tools 页 Tab 结构（页面级）

```
工具管理页 `/tools` 顶部标题「工具管理」+ Tab 栏：
   ├─ 内部工具（原「工具」Tab 改名）
   └─ MCP 工具（本界面，新增）
```
> 「调用日志」Tab 已迁出到「数据状态」分组下的「工具调用日志」独立页面（REQ-0183），不再占用 Tools 页 Tab。

### 3.2 MCP 工具 Tab 内部结构

```
标题区（Tab 内）：muted 描述（接入外部 MCP server，替代写代码接入外部系统）+「+ 添加 Server」主按钮（右上）
   ↓
工具条：搜索（按 server 名称）+ 传输方式筛选（全部/Streamable HTTP/SSE/stdio）+ 状态筛选（全部/已连接/未连接/异常）
   ↓
列表主体（表格）：server 清单（名称/传输方式/连接地址/状态/工具数/绑定 Agent/启用/操作）
   ↓
弹层（抽屉 Sheet）：
   ├─ Server 配置抽屉（新建/编辑：名称/传输方式/URL 或 command/鉴权/启用）
   ├─ 工具预览抽屉（连接测试 + 工具刷新 + 工具列表 + 绑定 Agent）
   └─ 删除确认（Dialog 二次确认）
   ↓
四态：加载 / 空 / 错误（重试）/ 权限
```

## 4. 列表 / 表单设计

### 4.1 Server 列表（Table）

`<table>`（`w-full text-sm`），列定义：

| 列 | 内容 | 备注 |
|---|---|---|
| 名称 | server `name`，可点击进「工具预览抽屉」 | 显示 name，不显示 id |
| 传输方式 | `transport` 中文标签（Streamable HTTP / SSE / stdio） | 枚举映射 |
| 连接地址 | HTTP/SSE 显示 `url`；stdio 显示 `command` + 省略 args | 过长 `truncate`，鉴权凭证绝不展示 |
| 状态 | 连接状态标签（语义色，见 §7） | 已连接 / 未连接 / 异常 / 连接中 |
| 工具数 | 已发现工具数量 | 空显示「—」 |
| 绑定 Agent | 绑定 Agent 数量（或「未绑定」） | 点击进绑定面板 |
| 启用 | 行内 switch（开/关） | 提交中 pending 禁用 |
| 操作 | 行内「测试连接」「刷新」+「更多」（⋯：编辑/绑定/删除） | 每行可见 ≤ 3，删除二次确认 |

- 主操作「+ 添加 Server」固定右上角。
- 分页 `pageSize=20`，支持搜索/筛选/排序；筛选字段（传输方式/状态）均在列表可见列。

### 4.2 Server 配置表单（抽屉 Sheet，新建/编辑）

| 字段 | 控件 | 必填 | 说明 |
|---|---|---|---|
| 名称 | Input | ✅ | server 名称，作为 `mcp.<server>.<tool>` 的 `<server>` 段来源（自动归一化） |
| 传输方式 | Select 下拉 | ✅ | Streamable HTTP / SSE / stdio |
| URL | Input | 条件必填 | HTTP/SSE 时必填 |
| command | Input | 条件必填 | stdio 时必填 |
| args | Input（可重复） | — | stdio 参数 |
| env | Key-Value 列表 | — | stdio 环境变量（secret 值加密存储） |
| Authorization | Input（password 型） | — | `Bearer` token 等；编辑时留空 = 不修改，明文不回显 |
| 其他 Headers | Key-Value 列表 | — | 自定义 header |
| 启用 | Switch | — | 默认开 |

- 依据「传输方式」动态切换 URL / command 区块（避免无关字段干扰）。
- 保存按钮提交中 `disabled` +「保存中…」，失败展示后端错误或兜底文案。

## 5. 详情 / 弹层

### 5.1 工具预览抽屉（点击 server 名称进入）

- **头部**：server 名称 + 状态标签 +「测试连接」「刷新工具」按钮（提交中 pending）。
- **连接摘要**：连接耗时、最近刷新时间（`YYYY-MM-DD HH:mm`）。
- **工具列表**：`mcp.<server>.<tool>` 名（等宽字体）+ `description` + 启用开关；空态引导「尚未发现工具，点击右上角刷新」。
- **绑定 Agent**：多选下拉（搜索选择器，显示 agent `name`），保存后写入 `agent.tools`（纳入 `mcp.*`）。

### 5.2 删除确认（Dialog）

删除 server 前二次确认（AlertDialog），文案说明「删除后该 server 的动态工具将不可用」，确认后触发删除并刷新列表；禁止 `window.confirm`。

## 6. 交互设计

- **刷新**：列表页「刷新」+ 工具预览抽屉「刷新工具」触发 `tools/list` 重新发现，成功后失效缓存并提示。
- **连接测试**：点击后展示连接中态（蓝色 info），成功/失败给语义反馈。
- **搜索/筛选/排序**：按 server 名称搜索；传输方式、状态筛选与列表列对齐；列表按名称/创建时间排序。
- **分页**：`pageSize=20`。
- **四态覆盖**：
  - 加载：`加载中…`
  - 空：`暂无 MCP Server，点击右上角添加`
  - 错误：展示错误信息 + 重试入口
  - 权限：无权限时明确提示，而非空白页。
- **鉴权凭证安全**：列表/详情/接口均不回显明文 token；编辑时留空 = 不修改。

## 7. 视觉与文案规范

### 7.1 连接状态标签配色

| 状态 | 文案 | 语义色 |
|---|---|---|
| connected | 已连接 | 绿 `success` |
| connecting | 连接中 | 蓝 `info` |
| disconnected | 未连接 | 灰 `neutral` |
| error | 异常 | 红 `error` |

### 7.2 传输方式标签

| 值 | 文案 |
|---|---|
| streamable-http | Streamable HTTP |
| sse | SSE |
| stdio | stdio |

> 颜色走语义色（UI.md §5.6：禁硬编码色值）；传输方式/状态枚举与后端对齐，禁止残留废弃取值。

## 8. 数据契约（草案，以 requirement 开发文档为准）

- 列表：`GET /mcp/servers?search=&transport=&status=&page=&pageSize=`
- 创建/更新：`POST /mcp/servers` · `PUT /mcp/servers/:id`
- 删除：`DELETE /mcp/servers/:id`
- 连接测试：`POST /mcp/servers/:id/test`
- 工具发现/刷新：`POST /mcp/servers/:id/discover`（`tools/list` → 落库缓存）
- 工具列表：`GET /mcp/servers/:id/tools`
- 绑定 Agent：复用 `PUT /agents/:id`（`tools` 字段纳入 `mcp.*`）

## 9. 边界与后续（Deferred）

- **本界面负责**：MCP server 配置、连接测试、工具发现/刷新、动态工具预览、绑定 agent。
- **本界面不负责**：内置工具的 CRUD/治理（走「内部工具」Tab，原 `/tools` 工具管理页）；对外 MCP server 端点（`/api/v1/mcp`，PLAN-0277 的 server 侧）；composio 代码迁移本身（REQ-0182）。
- **Deferred**：
  - server 级鉴权凭证的明文回显审计、工具发现的定时自动刷新调度、绑定 agent 的批量操作。

> 「调用日志」已按 REQ-0183 落地迁出到「数据状态」→「工具调用日志」独立页面，本节原 Deferred 项相应移除。
