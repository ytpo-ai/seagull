# 功能模块索引

## 系统功能层级

### 一级功能模块

| 模块 | 说明 | 状态 |
|------|------|------|
| **foundation** | 基础（员工 / 邀请 / 项目） | ⚠️ 待完善 |
| **agent** | Agent 智能体管理 | ✅ |
| **meeting** | 会议协作 | ✅ |
| **hr** | HR 管理 | ⚠️ 精简中 |
| **gateway** | 网关 | ✅ |
| **connector** | 外部 Agent 接入（Rock / ConnectorGateway / 认领） | 🔲 规划中 |
| **work-queue** | 工作队列（任务列表 / 任务分发） | ✅ |
| **message-center** | 消息中心 | ✅ |
| **channel** | 渠道接入（飞书等） | ✅ |
| **system** | 系统管理 | ✅ |
| **life-script** | LifeScript 八字分析预测（孵化项目） | 🔲 规划中 |

> 已废弃模块（EI / 研发智能、orchestration / 任务编排、discussion / 讨论空间、skill-market / 技能市场、ui-management / UI 管理）对应的功能文档已归档至各子目录 `archived/`，详见文末「已归档模块」。

---

## 二级功能详情

### 0. Foundation 模块 (foundation)

| 2级功能 | 说明 | 功能文档 |
|---------|------|----------|
| `foundation/employee` | 员工档案（类型/状态/层级） | (待完善) |
| `foundation/invitation` | 员工邀请 | (待完善) |
| `foundation/project` | 项目 | (待完善) |

### 1. Agent 模块 (agent)

| 2级功能 | 说明 | 功能文档 |
|---------|------|----------|
| `agent/agent_bot` | Agent BOT 管理 | `docs/feature/AGENT_BOT.md` |
| `agent/model_channel` | 模型接入渠道与模型库 | `docs/feature/AGENT_MODEL_CHANNEL.md` |
| `agent/agent_memo` | Agent 备忘录 | `docs/feature/AGENT_MEMO.md` |
| `agent/agent_skill` | Agent 技能绑定 | `docs/feature/AGENT_SKILL.md` |
| `agent/agent_mcp` | MCP 工具集成 | `docs/feature/AGENT_MCP.md` |
| `agent/agent_tool` | Agent 工具 | `docs/feature/AGENT_TOOL.md` |
| `agent/agent_runtime` | Agent 运行时 | `docs/feature/AGENT_RUNTIME.md` |
| `agent/agent_message` | Agent 协作消息 | `docs/feature/INNER_MESSAGE.md` |

### 2. Meeting 模块 (meeting)

| 2级功能 | 说明 | 功能文档 |
|---------|------|----------|
| `meeting/meeting_chat` | 会议聊天 | `docs/feature/MEETING_CHAT.md` |
| `meeting/meeting_context` | 上下文同步 | (待完善) |

### 3. HR 模块 (hr)

| 2级功能 | 说明 | 功能文档 |
|---------|------|----------|
| `hr/hr_account` | 账户管理 | (待完善) |
| `hr/hr_kpi` | KPI 考核 | (待完善) |

### 4. 网关模块 (gateway)

| 2级功能 | 说明 | 功能文档 |
|---------|------|----------|
| `gateway/api_management` | API 管理 | `docs/feature/GATEWAY_API_MANAGEMENT.md` |
| `gateway/auth` | 认证授权 | (待完善) |

### 4b. Connector 模块 (connector)

| 2级功能 | 说明 | 功能文档 |
|---------|------|----------|
| `connector/connector_client` | Rock 员工工作台（clone DSH，本地调度工具） | `docs/feature/CONNECTOR.md` |
| `connector/connector_gateway` | 云端网关（上报 / 反向推送 / 认领下发） | `docs/feature/CONNECTOR.md` |
| `connector/seat_claim` | agent bot 认领模型（D-033） | `docs/feature/CONNECTOR.md` |
| `connector/connector_onboarding` | Rock 入职流程（key → workspace → 专属助理引导） | `docs/feature/ROCK_ONBOARDING.md` |

### 4c. 工作队列模块 (work-queue)

| 2级功能 | 说明 | 功能文档 |
|---------|------|----------|
| `work-queue/task_list` | 工作队列条目（需求/任务列表、状态机、详情） | `docs/feature/WORK_QUEUE.md` |
| `work-queue/distribution` | 任务分发（指派/领取/执行 Bot 生命周期） | `docs/feature/WORK_QUEUE.md` |

### 5. 消息中心模块 (message-center)

| 2级功能 | 说明 | 功能文档 |
|---------|------|----------|
| `message-center/system_notifications` | 系统通知中心 | `docs/feature/MESSAGE_CENTER.md` |

### 6. 渠道模块 (channel)

| 2级功能 | 说明 | 功能文档 |
|---------|------|----------|
| `channel/feishu` | 飞书渠道接入（Webhook / 自建应用） | `docs/feature/CHANNEL.md` |

### 7. LifeScript 模块 (life-script)

| 2级功能 | 说明 | 功能文档 |
|---------|------|----------|
| `life-script/submission` | 八字信息提交 | `docs/feature/LIFE_SCRIPT.md` |
| `life-script/invite-code` | 邀请码管理 | `docs/feature/LIFE_SCRIPT.md` |
| `life-script/admin` | 独立管理台 | `docs/feature/LIFE_SCRIPT.md` |
| `life-script/auth` | 认证集成（Token 跳转 + 独立登录） | `docs/feature/LIFE_SCRIPT.md` |
| `life-script/report` | 报告生成（Agent 驱动） | `docs/feature/LIFE_SCRIPT.md` |

### 8. 系统管理模块 (system)

| 2级功能 | 说明 | 功能文档 |
|---------|------|----------|
| `system/usage_billing` | 用量与计费 | `docs/feature/USAGE_BILLING.md` |

---

## 功能文档清单

### 已创建的功能文档

| 文件 | 覆盖的 2级功能 |
|------|---------------|
| `docs/feature/AGENT_MEMO.md` | memo/memo_mcp, memo/memo_identity, memo/memo_evaluation, memo/memo_todo, memo/memo_topic |
| `docs/feature/AGENT_BOT.md` | agent/agent_bot |
| `docs/feature/AGENT_MODEL_CHANNEL.md` | agent/model_channel |
| `docs/feature/AGENT_MCP.md` | agent/agent_mcp |
| `docs/feature/AGENT_TOOL.md` | agent/tool |
| `docs/feature/AGENT_SKILL.md` | agent/skill |
| `docs/feature/AGENT_RUNTIME.md` | agent/agent_runtime |
| `docs/feature/INNER_MESSAGE.md` | agent/agent_message |
| `docs/feature/MEETING_CHAT.md` | meeting/meeting_chat |
| `docs/feature/GATEWAY_API_MANAGEMENT.md` | gateway/api_management |
| `docs/feature/CONNECTOR.md` | connector/connector_client, connector/connector_gateway, connector/seat_claim |
| `docs/feature/ROCK_ONBOARDING.md` | connector/connector_onboarding |
| `docs/feature/WORK_QUEUE.md` | work-queue/task_list, work-queue/distribution |
| `docs/feature/MESSAGE_CENTER.md` | message-center/system_notifications |
| `docs/feature/CHANNEL.md` | channel/feishu |
| `docs/feature/USAGE_BILLING.md` | system/usage_billing |
| `docs/feature/LIFE_SCRIPT.md` | life-script/submission, life-script/invite-code, life-script/admin, life-script/auth, life-script/report |

### 待完善的功能文档

（暂无）

---

## 已归档（废弃）模块

以下模块已于 2026-10-28 随提交 `5abf242`（remove EI/orchestration/discussion/skill-market/ui-management modules）删除，相关功能文档已归档至 `docs/feature/archived/`：

| 原模块 | 说明 | 归档文档 |
|--------|------|----------|
| **engineering-intelligence** | 工程智能 / 研发智能（含项目孵化） | `docs/feature/archived/ENGINEERING_INTELLIGENCE.md`、`PROJECT_ INCUBATION.md` |
| **orchestration** | 任务编排 | `docs/feature/archived/ORCHETRATION_TASK.md`、`ORCHETRATION_SCHEDULER.md` |
| **discussion** | 讨论空间 | `docs/feature/archived/DISCUSSION_SPACE.md` |
| **ui-management** | UI 管理（图标管理） | `docs/feature/archived/SYSTEM_UI_MANAGEMENT.md` |

其余各子目录（`plan/`、`requirement/`、`development/`、`technical/`、`guide/`、`api/`、`issue/` 等）下的废弃文档也已同步归档至各自 `archived/` 目录。

---

## 文档层级与追溯关系

```
功能文档 (feature/)
    │
    ├── 追溯 ──► 规划文档 (plan/)
    │               └── 拆解 ──► 需求文档 (requirement/)
    │                              ├── 执行 ──► 开发记录 (development/)
    │                              └── 修复 ──► 修复记录 (issue/fix/)
    ├── 引用 ──► 技术文档 (technical/)
    └── 引用 ──► API文档 (api/)
```

**追溯机制**：每个 feature 文档中维护 **需求追溯表**，串联 plan → requirement → development → fix 的完整链路。详见 `docs/rules/FEATURE.md` §2.3 和 `docs/rules/REQUIREMENT.md`。
