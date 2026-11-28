# 产品文档（Product）

> 本目录承载 Seagull 的产品层表达：核心定位、产品决策、以及**按 2级功能组织的产品设计文档**。
> 与既有文档体系的关系：`docs/product/` 是「为什么做 / 做什么」的**上游**，`docs/feature → plan → requirement → development/fix` 是「怎么做」的**下游**。

## 组织原则

- **全局文档**（定位/角色/记忆/决策/真相源）定义跨功能的、全局一致的产品事实。
- **功能产品文档**（根目录，`<2级功能>.md`）以 **2级功能为基础单位**，每个 2级功能一份，定义该功能的确定性事实（枚举/状态机/字段）、定位与边界。
- **UI 描述文档**（`ui/`）描述界面形态（IA/页面/交互/状态呈现），是产品文档的 UI 侧表达，**被产品文档「关联」章节引用**。
- 一个 2级功能 = 一份产品文档 = 一个可独立确认/审计的真相源单元。
- 功能产品文档**直接放 `docs/product/` 根目录**，不建 `features/` 子目录（避免与 `docs/feature/` 功能文档歧义）。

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
| `TASK_LIST.md` | 工作队列（任务列表 / 看板）产品设计 |
| `<2级功能>.md` | **2级功能产品文档**（根目录，一个 2级功能一份） |
| `ui/` | **UI 描述文档**（界面 IA/页面/交互/状态呈现），被产品文档引用 |
| `_TEMPLATE.md` | 2级功能产品文档模板 |

## 2级功能产品文档规划（根目录，以 2级功能为基础单位）

功能产品文档**直接放 `docs/product/` 根目录**，文件名为 `<2级功能>.md`（大写 + 下划线）。规划如下：

```
docs/product/
├─ EMPLOYEE.md              # foundation · 员工档案
├─ INVITATION.md            # foundation · 员工邀请
├─ PROJECT.md               # foundation · 项目
├─ AGENT_BOT.md             # agent · Agent BOT 管理
├─ AGENT_RUNTIME.md         # agent · Agent 运行时
├─ AGENT_MEMO.md            # agent · 备忘与记忆
├─ AGENT_TOOL.md            # agent · 工具
├─ AGENT_SKILL.md           # agent · 技能
├─ AGENT_MESSAGE.md         # agent · 协作消息
├─ AGENT_MCP.md             # agent · MCP 集成
├─ MEETING_CHAT.md          # meeting · 会议聊天
├─ MEETING_CONTEXT.md       # meeting · 上下文同步
├─ HR_ACCOUNT.md            # hr · 账户管理
├─ HR_KPI.md                # hr · KPI 考核
├─ API_MANAGEMENT.md        # gateway · API 管理
├─ AUTH.md                  # gateway · 认证授权
├─ CONNECTOR_CLIENT.md      # connector · Rock 员工工作台
├─ CONNECTOR_GATEWAY.md     # connector · 云端网关
├─ SEAT_CLAIM.md            # connector · 认领模型
├─ TASK_LIST.md             # work-queue · 工作队列（任务列表）✅ 已建
├─ DISTRIBUTION.md          # work-queue · 任务分发
├─ SYSTEM_NOTIFICATIONS.md  # message-center · 系统通知
├─ FEISHU.md                # channel · 飞书
├─ SUBMISSION.md · INVITE_CODE.md · ADMIN.md · AUTH.md · REPORT.md  # life-script
└─ USAGE_BILLING.md         # system · 用量计费
```

> 注：`MODEL_CHANNEL.md`（agent · 模型渠道）、`CONNECTOR_CLIENT_AND_GATEWAY.md`（connector · 合并文档）为早期已有文档，保持原名；后续新增按 `<2级功能>.md` 单文件命名。

## 2级功能 → 产品文档 索引（状态）

| 1级 | 2级功能 | 产品文档 | 状态 |
|---|---|---|---|
| foundation | employee | [`EMPLOYEE.md`](EMPLOYEE.md) | ✅ 已建（含部门/岗位/邀请闭环） |
| foundation | invitation | [`EMPLOYEE.md`](EMPLOYEE.md)（邀请闭环并入员工/团队管理） | ✅ 已建（并入） |
| foundation | project | `PROJECT.md` | ⚠️ 待建 |
| agent | agent_bot | `AGENT_BOT.md` | ⚠️ 待建 |
| agent | agent_runtime | `AGENT_RUNTIME.md` | ⚠️ 待建 |
| agent | agent_memo | `AGENT_MEMO.md` | ⚠️ 待建 |
| agent | agent_tool | `AGENT_TOOL.md` | ⚠️ 待建 |
| agent | agent_skill | `AGENT_SKILL.md` | ⚠️ 待建 |
| agent | agent_message | `AGENT_MESSAGE.md` | ⚠️ 待建 |
| agent | agent_mcp | `AGENT_MCP.md` | ⚠️ 待建 |
| meeting | meeting_chat | `MEETING_CHAT.md` | ⚠️ 待建 |
| meeting | meeting_context | `MEETING_CONTEXT.md` | ⚠️ 待建 |
| hr | hr_account | `HR_ACCOUNT.md` | ⚠️ 待建 |
| hr | hr_kpi | `HR_KPI.md` | ⚠️ 待建 |
| gateway | api_management | `API_MANAGEMENT.md` | ⚠️ 待建 |
| gateway | auth | `AUTH.md` | ⚠️ 待建 |
| agent | model_channel | `MODEL_CHANNEL.md` | ✅ 已有 |
| connector | connector_client / connector_gateway / seat_claim | `CONNECTOR_CLIENT_AND_GATEWAY.md` | ✅ 已有（合并文档，后续可拆分） |
| work-queue | task_list / distribution | [`TASK_LIST.md`](TASK_LIST.md)（task_list 已建，distribution 待建） | ⚠️ 部分已建 |
| message-center | system_notifications | `SYSTEM_NOTIFICATIONS.md` | ⚠️ 待建 |
| channel | feishu | `FEISHU.md` | ⚠️ 待建 |
| life-script | submission / invite-code / admin / auth / report | `SUBMISSION.md` / `INVITE_CODE.md` / `ADMIN.md` / `AUTH.md` / `REPORT.md` | ⚠️ 待建 |
| system | usage_billing | `USAGE_BILLING.md` | ⚠️ 待建 |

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
- [x] 工作队列（任务列表 / 看板）产品设计已落盘（`TASK_LIST.md`）
- [ ] 基础模块产品定义确认中（员工 ✅ / 邀请 ✅（并入 EMPLOYEE.md）/ 项目 / 账户 / HR 待过）
- [ ] 各 2级功能产品文档逐步补建（按基础 → Agent → 其他 顺序）
