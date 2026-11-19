# Agent Skill（Skill 管理）UI 描述

> 关联产品文档：`docs/product/`（Agent 技能绑定，2级功能 `agent/agent_skill`）
> 状态：⚠️ 待确认
> 通用规则：`docs/rules/UI.md`（权威）· `docs/guide/FRONTEND_GUIDELINE.md`
> 功能文档：`docs/feature/AGENT_SKILL.md`

## 1. 背景与目标

Skill 管理页是智能体管理下的「技能库」管理界面：创建/编辑 Skill、维护 Skill 与 Agent 的绑定、同步 `docs/skill/*.md` 文档。核心诉求是**降低创建成本**——从「10+ 字段手填」收敛为「选数据源 → 解析回填 → 只补无法解析字段」，并让列表可扫描、可排序。

## 2. 页面定位与入口

| 项 | 值 |
|---|---|
| 路由 | `/skills` |
| 菜单位置 | 侧边栏「智能体管理」→「Skill」 |
| 页面类型 | 列表 + 创建向导 + 详情抽屉 |
| 权限 | 登录可见；生命周期动作（审核/弃用）按当前用户权限 gate |

## 3. 页面结构（自上而下）

```
标题区（「Skill 管理」+ 一行 muted 描述）
   ↓
工具条（搜索 + 状态筛选 + 分类筛选 + 项目筛选 + 排序 + 每页条数 + 「同步文档」「新增 Skill」）
   ↓
列表主体（表格：名称 / 分类 / 项目 / 状态 / 归属 Agent / 更新时间 + 行内操作 ≤3）
   ↓
分页 / 空态 / 加载态 / 错误态（含重试）
```

## 4. 列表 / 表单设计

### 4.1 列表（表格）

| 列 | 内容 | 备注 |
|---|---|---|
| 名称 | `name` | 主键，可点击进入详情 |
| 分类 | `category`（中文标签） | 语义徽标 |
| 项目 | `projectId` → 项目名 / 全局 | 空=全局、有值=项目名 |
| 状态 | `status`（中文 + 语义色） | 见 §7 状态色 |
| 归属 Agent | 绑定 Agent 名称（多个） | 徽标组 |
| 更新时间 | `updatedAt`（本地化时间） | 排序默认字段 |

- 行内操作 ≤ 2：查看 / 编辑、删除（删除二次确认 `ConfirmDialog`）。
- 排序字段：更新时间 / 名称 / 分类；筛选：状态、分类、项目（全部/全局/项目）。

### 4.2 创建/编辑表单（字段收敛）

保留字段（有运行时作用 + 必要身份）：

| 字段 | 必填 | 来源 | 说明 |
|---|---|---|---|
| `name` | ✅ | 解析 / 手动 | 名称 |
| `description` | ✅ | 解析 / 手动 | 描述 |
| `category` | — | 手动补（默认 general） | 分类 |
| `projectId` | — | 手动（默认全局） | 项目归属：空=全局、有值=项目专属 |
| `tags` | — | 解析 / 手动 | 标签 |
| `status` | — | 手动补（默认 `active`） | 状态 |
| `content` | ✅ | 解析 / 编辑 | 正文（左栏） |
| `metadata` | — | 解析（只读，不可编辑） | 信息性元数据（含 `importedFrom` 源 hash） |

> 已下线字段（前端表单不再暴露，后端 schema + MCP 工具一并下线）：`sourceType`/`sourceUrl`/`repoId`/`provider`/`version`/`confidenceScore`/`usageCount`/`discoveredBy`/`lastVerifiedAt`。
> 已从编辑 UI 移除：`promptTemplateRef`（运行时绑定，prompt 库导入已改为快照，schema 字段保留仅存量兼容）。

## 5. 详情 / 弹层

- **详情抽屉**（右侧 Sheet）：「详情 / Agent 绑定」双 Tab。
  - 详情 Tab：顶部「生命周期动作区」（按状态 + 权限渲染「审核通过/驳回/弃用」，见 §6.3）+ 左右分栏（左「正文 content」、右字段 name/description/category/projectId/tags/status）；metadata 只读不编辑；「保存修改」提交（乐观更新 + 失败回滚 + pending 禁用）。
  - Agent 绑定 Tab：Agent 勾选列表（搜索/过滤 + 全选当前列表），按差异批量提交绑定/解绑。
- **创建向导**（详见 §6）：两步（全屏）+ 左右分栏，替代原单一弹窗。

## 6. 交互设计

### 6.1 创建向导（两步，全屏）

**第一步：选数据编辑方式（`<select>` 四选一 + 「下一步」按钮）**

| 数据源 | 交互 | 解析来源 |
|---|---|---|
| 本地文件 | `<input type="file">` 选 `.md`，前端 `FileReader` 读文本 | frontmatter |
| 文件 url | 填 url，后端 `POST /skills/parse` 拉取解析（SSRF 防护） | frontmatter |
| prompt 库 | 选 `scene + role`，取已发布模板 `content` 快照复制 | 无 frontmatter |
| 直接编辑 | 无前置输入，直接进入第二步 | 手动 |

- 第一步用 `<select>` 选择数据源；「下一步」按钮**满足条件才 enable**：本地文件→已选文件、url→已填、prompt→已选 scene+role、直接编辑→恒可用。
- 点击「下一步」触发解析（本地文件/url/prompt），成功后进入第二步。

**第二步：左右分栏**

```
┌───────────────────────────┬──────────────────────────┐
│ 左：文档编辑（content 正文）│ 右：字段编辑               │
│   Markdown 正文           │  name / description       │
│   （导入时预填）           │  category / projectId     │
│                           │  tags / status            │
│                           │  ← 从左栏解析回填          │
└───────────────────────────┴──────────────────────────┘
```

- 右栏字段从左栏内容解析（有 frontmatter 时自动回填；prompt 库/直接编辑时手动填）。
- prompt 库来源：快照 `content`，**不写 `promptTemplateRef`**；右栏字段手动填。
- 源 hash 埋点：本地文件/文件 url/prompt 库三类来源写 `metadata.importedFrom = { source, path?/url?/scene?/role?, sourceHash, importedAt }`；「直接编辑」不记录；「检测更新」本次不实现。

### 6.2 四态覆盖

- 加载：`加载中…`
- 空列表：`暂无数据，点击右上角新增`
- 错误：展示错误信息 + 重试入口
- 无权限：明确提示，非空白页

### 6.3 生命周期动作（candidate 审核 / 弃用）

**状态机**（后端 `skill-lifecycle.service.ts`）：

```
candidate ──promote──▶ active ──deprecate──▶ deprecated
    └──────reject──▶ deprecated
experimental ──migrate──▶ candidate
disabled     ──migrate──▶ deprecated
```

**动作 × 状态矩阵**（前端按状态 + 权限渲染）：

| 当前状态 | 动作 | 结果 | 二次确认 |
|---|---|---|---|
| candidate | 审核通过（promote） | active | 轻量确认 |
| candidate | 驳回（reject） | deprecated | danger 二次确认 |
| active | 弃用（deprecate） | deprecated | danger 二次确认 |
| experimental | 迁移为候选（migrate） | candidate | 轻量确认 |
| deprecated / disabled | （终态）无动作 | — | — |

**UI 承载**：

- 详情抽屉「详情」Tab 顶部「生命周期区」：状态徽标（语义色）+ 动作按钮（按状态/权限渲染）。
- 列表状态列：语义色徽标；`candidate` 用「待审核」醒目文案。
- 状态筛选器补 `candidate` 选项；可选工具条加「待审核(N)」快捷筛选角标。

**交互规范**：弃用/驳回（破坏性）走 `ConfirmDialog(variant="danger")`；审核通过/迁移（确认性）轻量确认 + toast；提交 pending 禁用 + 失败可见错误。

**权限 gate（已定，分人类 / agent bot）**：

- 人类员工：均可执行审核（promote/reject）与弃用（deprecate），当前不设角色限制。
- agent bot：仅「HR 总监」角色可经 skill 工具（MCP）执行审核；其他 agent bot 不可。当前 `agent-skill-tool-handler` 仅有 list/create，**无审核工具，暂不创建**（待需要时另立）。
- 实现：前端按身份（人类/agent）gate 动作按钮；后端 lifecycle controller 补守卫（人类放行，agent bot 校验 HR 总监角色）。

**审计记录**：审核/弃用动作写入系统操作日志（`OperationLog`），不单独建 skill audit 字段/时间线。注意 `OperationLog.humanEmployeeId` 为 required，agent bot 经工具审核时需确认落 `assistantAgentId` + `humanEmployeeId` 兜底。

## 7. 视觉与文案规范

- 状态语义色（`docs/rules/UI.md` §5.6.22）：`active` 绿 / `experimental` 黄 / `deprecated` 灰 / `disabled` 红 / `candidate` 信息蓝。
- 颜色一律语义 token（`bg-card`/`text-foreground`/`text-muted-foreground`/`border-border`/`bg-muted`/`destructive`/`success`/`warning`/`info`），禁硬编码色值，保证暗色主题可用。
- 控件复用 `app/frontend/src/components/ui/*`（Button/Input/Select/Textarea/Badge/Sheet/ConfirmDialog）。
- 术语：全站统一（「Skill」/「技能」以 `docs/rules/UI.md` 与现有术语对齐为准）。
- 删除/破坏性操作二次确认，禁原生 `window.confirm`/`alert`。

## 8. 数据契约（草案）

> 以 requirement 开发文档为准。

- 列表：`GET /skills`（status/category/projectId/search/page/pageSize/sort/order）
- 解析：`POST /skills/parse`（`{ content? | filePath? | url? }` → `name/description/tags/projectId/content/metadata/category/sourceHash`）
- 创建：`POST /skills`（收敛后字段 + `projectId` + `metadata.importedFrom`）
- 更新：`PUT /skills/:id`
- 删除：`DELETE /skills/:id`
- 绑定：`POST /skills/assign`、`GET /skills/all-skill-agents`
- 同步：`POST /skills/docs/sync`
- 生命周期（可选）：`POST /skills/:id/review`、`POST /skills/:id/deprecate`

## 9. 边界与后续（Deferred）

- 本界面负责：Skill 增删改查、四数据源创建、Agent 绑定、文档同步。
- 本界面不负责：Prompt 模板本身的管理（属 prompt 库/registry）；运行时 skill 内容解析（属 agent 运行时）。
- Deferred：
  - 「检测更新」（对比 `sourceHash` 发现文件/模板漂移并提示重新导入）。
  - metadata 结构化编辑（JSON 校验高亮或结构化表单）。
  - Agent 绑定搜索多选/分页增强。
  - agent bot 审核 skill 的 MCP 工具（含 HR 总监权限校验，待需要时另立）。
  - `disabled → active` 恢复接口（后端无对应动作）。
