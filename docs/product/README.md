# 产品文档（Product）

> 本目录承载 Seagull 的产品层表达：核心定位、产品决策、以及**按 2级功能组织的产品设计文档**。
> 与既有文档体系的关系：`docs/product/` 是「为什么做 / 做什么」的**上游**，`docs/feature → plan → requirement → development/fix` 是「怎么做」的**下游**。

## 组织原则

- **全局文档**（定位/角色/记忆/决策/真相源）定义跨功能的、全局一致的产品事实。
- **功能产品文档**（`features/`）以 **2级功能为基础单位**，每个 2级功能一份，定义该功能的确定性事实（枚举/状态机/字段）、定位与边界。
- **UI 描述文档**（`ui/`）描述界面形态（IA/页面/交互/状态呈现），是产品文档的 UI 侧表达，**被产品文档「关联」章节引用**。
- 一个 2级功能 = 一份产品文档 = 一个可独立确认/审计的真相源单元。

## 目录结构

| 文件/目录 | 定位 |
|---|---|
| `README.md` | 索引 + 产品文档规划（本文件） |
| `POSITIONING.md` | 全局：产品核心定位 |
| `TEAM_AND_ROLE.md` | 全局：团队与角色 |
| `MEMORY.md` | 全局：记忆落地设计 |
| `DECISIONS.md` / `PENDING_DECISIONS.md` | 全局：已决策 / 待决策 |
| `ENUMS_AND_STATES.md` | 全局：确定性事实真相源（枚举/状态机索引，跨功能速查） |
| `CONNECTOR_CLIENT_AND_GATEWAY.md` | Connector 产品设计（覆盖 connector/* 三个 2级功能） |
| `MODEL_CHANNEL.md` | 模型接入渠道与模型库 产品设计（官方/第三方/内部渠道 + 模型系列） |
| `features/` | **按 2级功能组织**的产品设计文档 |
| `ui/` | **UI 描述文档**（界面 IA/页面/交互/状态呈现），被产品文档引用 |
| `_TEMPLATE.md` | 2级功能产品文档模板 |

## features/ 规划（以 2级功能为基础单位）

```
features/
├─ foundation/
│   ├─ employee.md          # 员工档案
│   ├─ invitation.md        # 员工邀请
│   └─ project.md           # 项目
├─ agent/
│   ├─ agent_bot.md          # Agent BOT 管理
│   ├─ agent_runtime.md     # Agent 运行时
│   ├─ agent_memo.md        # 备忘与记忆
│   ├─ agent_tool.md        # 工具
│   ├─ agent_skill.md       # 技能
│   ├─ agent_message.md     # 协作消息
│   └─ agent_mcp.md         # MCP 集成
├─ meeting/
│   ├─ meeting_chat.md      # 会议聊天
│   └─ meeting_context.md   # 上下文同步
├─ hr/
│   ├─ hr_account.md        # 账户管理
│   └─ hr_kpi.md            # KPI 考核
├─ gateway/
│   ├─ api_management.md    # API 管理
│   └─ auth.md              # 认证授权
├─ connector/
│   ├─ connector_client.md  # Rock 员工工作台
│   ├─ connector_gateway.md # 云端网关
│   └─ seat_claim.md        # 认领模型
├─ work-queue/
│   ├─ task_list.md         # 工作队列（任务列表）
│   └─ distribution.md      # 任务分发
├─ message-center/
│   └─ system_notifications.md
├─ channel/
│   └─ feishu.md
├─ life-script/
│   ├─ submission.md · invite-code.md · admin.md · auth.md · report.md
└─ system/
    └─ usage_billing.md
```

## 2级功能 → 产品文档 索引（状态）

| 1级 | 2级功能 | 产品文档 | 状态 |
|---|---|---|---|
| foundation | employee | `features/foundation/employee.md` | ⚠️ 待建 |
| foundation | invitation | `features/foundation/invitation.md` | ⚠️ 待建 |
| foundation | project | `features/foundation/project.md` | ⚠️ 待建 |
| agent | agent_bot | `features/agent/agent_bot.md` | ⚠️ 待建 |
| agent | agent_runtime | `features/agent/agent_runtime.md` | ⚠️ 待建 |
| agent | agent_memo | `features/agent/agent_memo.md` | ⚠️ 待建 |
| agent | agent_tool | `features/agent/agent_tool.md` | ⚠️ 待建 |
| agent | agent_skill | `features/agent/agent_skill.md` | ⚠️ 待建 |
| agent | agent_message | `features/agent/agent_message.md` | ⚠️ 待建 |
| agent | agent_mcp | `features/agent/agent_mcp.md` | ⚠️ 待建 |
| meeting | meeting_chat | `features/meeting/meeting_chat.md` | ⚠️ 待建 |
| meeting | meeting_context | `features/meeting/meeting_context.md` | ⚠️ 待建 |
| hr | hr_account | `features/hr/hr_account.md` | ⚠️ 待建 |
| hr | hr_kpi | `features/hr/hr_kpi.md` | ⚠️ 待建 |
| gateway | api_management | `features/gateway/api_management.md` | ⚠️ 待建 |
| gateway | auth | `features/gateway/auth.md` | ⚠️ 待建 |
| agent | model_channel | `MODEL_CHANNEL.md` | ✅ 已有 |
| connector | connector_client / connector_gateway / seat_claim | `CONNECTOR_CLIENT_AND_GATEWAY.md` | ✅ 已有（后续可迁移 `features/connector/`） |
| work-queue | task_list / distribution | [`features/work-queue/task_list.md`](features/work-queue/task_list.md)（task_list 已建，distribution 待建） | ⚠️ 部分已建 |
| message-center | system_notifications | `features/message-center/system_notifications.md` | ⚠️ 待建 |
| channel | feishu | `features/channel/feishu.md` | ⚠️ 待建 |
| life-script | submission / invite-code / admin / auth / report | `features/life-script/*.md` | ⚠️ 待建 |
| system | usage_billing | `features/system/usage_billing.md` | ⚠️ 待建 |

## 产品文档模板

- 每个 2级功能产品文档遵循 [`_TEMPLATE.md`](_TEMPLATE.md)：定位 → 确定性事实 → 状态机 → 边界 → 关联。
- 每个 UI 描述文档遵循 [`ui/_TEMPLATE.md`](ui/_TEMPLATE.md)：背景 → 页面定位 → 页面结构 → 列表/表单 → 交互 → 视觉 → 数据契约 → 边界。

## 约定

1. **产品需求只有「确定表达」才落盘**到产品文档；讨论中的草稿先在对话中确认，确认后再写入。
2. **决策**：已确认的写入 `DECISIONS.md`（含结论 + 理由 + 日期 + 影响）；未定的写入 `PENDING_DECISIONS.md`，讨论出结论后移入 `DECISIONS.md` 并标记已解决。
3. 决策编号：`D-<NNN>`（已决策）、`P-<NNN>`（待讨论）。
4. **确定性事实（枚举/状态机/字段取值）**：确认后同时回填 `ENUMS_AND_STATES.md`（全局真相源索引）+ 对应 2级功能产品文档。
5. 产品定位定稿后，向下拆分为 `docs/plan/` → `docs/requirement/` → `docs/development/`。

## 当前进度

- [x] 产品核心定位、团队角色、记忆、Connector 产品设计已落盘
- [x] 确定性事实真相源 `ENUMS_AND_STATES.md` 已建立（按功能模块盘点）
- [x] 产品-UI 一致性审计 skill 已落盘（`docs/skill/product-ui-consistency.md`）
- [ ] 基础模块产品定义确认中（员工 ✅ / 邀请 / 项目 / 账户 / HR 待过）
- [ ] 各 2级功能产品文档逐步补建（按基础 → Agent → 其他 顺序）
