# 产品确定性事实真相源（枚举 / 状态机 / 字段取值）

> 目的：补齐「产品设计的确定性依据」。按**功能模块**组织，列出各模块的确定性事实（枚举、层级、状态机、约束字段），标注产品定义状态；⚠️ 项需产品负责人确认权威取值后回填。
> 状态图例：✅ 已有产品定义 · 🔶 已定义但代码漂移 · ⚠️ 无产品定义（待确认）· ⏸️ 暂缓（待重新设计）· ⏹️ 不纳入产品定义（废弃/不重要）。
> 关联：`DECISIONS.md` · `POSITIONING.md` · `TEAM_AND_ROLE.md` · 审计 skill `docs/skill/product-ui-consistency.md`。

---

## 0. 总览

| 状态 | 数量 | 含义 |
|---|---|---|
| ✅ 已有产品定义 | 8 | 可直接作为审计真相源 |
| 🔶 已定义但代码漂移 | 5 | 定义有、实现是旧版（重点修复） |
| ⚠️ 无产品定义 | 约 55 | 需逐条确认权威取值 |

---

# 第一部分：基础模块

## 1. 员工（employee）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| EmployeeType | `human` | ✅ | 仅 `human` 一种（2026-11-15 确认） |
| EmployeeStatus | `active / probation / terminated / on_leave / suspended` | ✅ | 5 态都要（2026-11-15 确认） |
| EmployeeRole（人类岗位） | `founder/co_founder/ceo/cto/manager/senior/junior/intern` | ⏹️ | 不重要，不纳入产品定义（2026-11-15 确认） |
| EmployeeTier（员工层级） | `admin / employee` | ✅ | `admin（管理员）/ employee（普通员工）` 2 级，**与 agent bot 职级无关**（2026-11-15 确认，代码已迁移） |

## 2. 邀请（invitation）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| InvitationStatus | `pending / accepted / expired / cancelled` | ✅ | 4 态（2026-11-15 确认） |
| InvitationTier（邀请身份） | `admin / employee` | ✅ | `admin（管理员）/ employee（普通员工）` 2 级（2026-11-28 确认，替代历史 InvitationRole） |
| InvitationRole | 已移除（并入 tier） | ⏹️ | 废弃，不再写入（2026-11-28） |

## 3. 项目（project）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| project status | 无（代码未定义） | 🔶 | `active（活跃）/ archived（归档）` 2 态（2026-11-15 确认，代码待实现） |

## 4. 账户与 API Key（auth / api-keys）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| api-key type | `LLM / OTHER` | ⏹️ | API Key 计划从系统删除（渠道已直配，意义不大），不纳入产品定义（2026-11-15 确认） |

## 5. HR / 评价（hr / hr-evaluation）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| evaluation actor（评分主体） | `human / hr-bot` | ✅ | D-024「人类 + HR 双主体」（2026-11-15 确认） |
| score dimensions（评分维度 3 维） | 完成质量 / 成本效率 / 时间效率 | ✅ | D-024 |
| feedback paths（反馈 3 路） | agent改进 / 记忆权重 / skill权重 | ✅ | D-024 |

---

# 第二部分：Agent 相关模块

## 6. Agent BOT 管理（agent_bot）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| agent tier（能力层级） | `leadership / operations / temporary` | 🔶 | `core_kernel / manager / executor / intern`（D-005/D-007/D-032） |
| agent roleCode 集合 + 层级映射 | 13+ 个，映射层级错（专属助理→leadership、HR→operations） | 🔶 | D-007 13 个 roleCode；专属助理=executor、HR=core_kernel（D-032） |
| agent lifecycle | `active / superseded / archived` | ✅ | 3 态（2026-11-15 确认）；流转关系见 D-026 岗位交接 |
| agent-role status | `active / inactive` | ✅ | 2 态（2026-11-15 确认） |

## 7. Agent 运行时（agent_runtime）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| session scenario | `meeting / task / plan / chat` | ✅ | 4 态（2026-11-15 确认） |
| session status | `active / archived / closed` | ✅ | 3 态（2026-11-15 确认） |
| message role | `system / user / assistant / tool` | ✅ | 4 态（2026-11-15 确认） |
| message status | `pending / streaming / completed / error` | ✅ | 4 态（2026-11-15 确认） |
| finish reason | `stop/tool-calls/error/cancelled/paused/max-rounds` | ✅ | 6 态（2026-11-15 确认） |
| part type | `text/reasoning/tool_call/tool_result/system_event/step_start/step_finish` | ✅ | 7 态（2026-11-15 确认） |
| part status | `pending/running/completed/error/cancelled` | ✅ | 5 态（2026-11-15 确认） |
| run engine | `native / opencode` | 🔶 | 遗弃 `opencode`、收敛为 `native`（runtime 主动 start opencode session 功能遗弃，2026-11-15 确认） |
| run status | `pending/running/completed/failed/cancelled/paused` | ✅ | 6 态（2026-11-15 确认） |
| action-log context type | `chat / orchestration` | 🔶 | 应与 session scenario 一致 → `meeting/task/plan/chat`（2026-11-15 确认） |

## 8. Agent 备忘与记忆（agent_memo + memory）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| memory scope | `self / team / org` | ✅ | D-015（若 memory 重设计，本项一并重审） |
| memory type | `core / episodic / semantic` | ⏸️ | 暂缓：agent memory 后续重新设计（2026-11-15） |
| memory status | `candidate / active / superseded / archived` | ⏸️ | 暂缓：agent memory 后续重新设计（2026-11-15） |
| memo kind（备忘类型） | `identity/todo/topic/history/draft/custom/evaluation/achievement/criticism/deduction`（10 类） | ⏸️ | 暂缓：agent memory 后续重新设计（2026-11-15） |
| memo type | `knowledge / standard` | ⏸️ | 暂缓：agent memory 后续重新设计（2026-11-15） |
| todo status | `pending / in_progress / completed / cancelled` | ⏸️ | 暂缓：agent memory 后续重新设计（2026-11-15） |

## 9. Agent 工具（agent_tool）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| tool category | `code_execution/web_search/file_operation/data_analysis/video_editing/api_call/custom` | ⏸️ | 暂缓：agent_tool 后续重新设计（2026-11-15） |
| tool status | `active / hidden / deprecated` | ⏸️ | 暂缓：agent_tool 后续重新设计（2026-11-15） |
| permission level | `basic / intermediate / advanced / admin` | ⏸️ | 暂缓：agent_tool 后续重新设计（2026-11-15） |
| toolkit auth | `oauth2 / apiKey / none` | ⏸️ | 暂缓：agent_tool 后续重新设计（2026-11-15） |

## 10. Agent 技能（agent_skill）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| skill source | `manual / github / web / internal` | ✅ | 4 类（2026-11-15 确认） |
| skill status | `active/experimental/deprecated/disabled/candidate` | 🔶 | 按 D-025 收敛为「候选→审核→激活→废弃」生命周期，代码 5 态需迁移（2026-11-15 确认） |

## 11. Agent 协作消息（agent_message / inner-message）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| inner-message type | `direct / subscription` | ✅ | 2 态（2026-11-15 确认） |
| inner-message status | `sent/delivered/processing/processed/failed` | ✅ | 5 态（2026-11-15 确认） |

## 12. 工作队列（work-queue）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| work item type | `requirement / task` | ✅ | D-030 |
| work item status | `pending/in-progress/bot-completed/awaiting-review/done/cancelled`（6 态；需求与任务统一） | 🔶 | 需求与任务统一状态机：`pending → in-progress → bot-completed → awaiting-review → done`；`in-progress → bot-completed` 由执行 bot 经 `task.update(status=bot-completed, note=...)` 自报（note=任务完结证明，REQ-0256 移除 `run.complete` 自动流转）；`submit` 仅 `bot-completed → awaiting-review`；`cancelled` 软删除终态（默认列表隐藏）；`done` 含子结果 `resolution: accepted/rejected`（均为完成）；`continue` 为动作（打回 in-progress），非独立状态。`blocked` 已移出 status（见下）。验收动作（`accept`/`reject`/`continue`）均可携带 `reason` 备注写入 `history`（2026-11-20）。收敛史：2026-11-18 收敛 6 态（删 `planning/planned`）→ 2026-11-20 新增 `bot-completed` 7 态 → 2026-11-20 晚 `blocked` 移出 status，收敛 6 态（🔶 待迁移） |
| work item history source | `human-api/bot-mcp/system` | ✅ | 状态流转触发源（REQ-0256）：人接口触发 `human-api` + 触发人 ID；bot MCP 自报 `bot-mcp` + bot ID；系统自动 `system`（如停滞重派 sweepStalled） |
| work item history actorType | `human/bot/system` | ✅ | 触发人类型（REQ-0256），与 `actorId`（触发人/bot ID）配套写入 `history`；每条 `history` 含 `source/actorType/actorId/at/note`（note 可空） |
| work item blocked | `blocked`（status） | 🔶 | `blocked` 由 status 改为**标志位**（方案 A，2026-11-20 确认）：`isBlocked: boolean` + `blockReason?: string`；`status` 保留进度；阻塞/解阻只翻转 `isBlocked`，卡片原地标红（🔶 待迁移） |
| agent task status | `queued/running/succeeded/failed/cancelled`（5 态） | ⚠️ | 与 work item 6 态是两套，关系待确认 |
| agent task event type | `status/progress/token/tool/result/error/heartbeat` | ⚠️ | 待确认 |

## 13. 模型与渠道（models / providers）

> 详细定义见产品文档 [`MODEL_CHANNEL.md`](./MODEL_CHANNEL.md)。

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| provider type | `openai-compatible / anthropic / gemini` | ✅ | 3 态（2026-11-25 确认） |
| provider auth | `api-key` | ✅ | 仅 `api-key`（2026-11-25 确认） |
| provider status | `active / disabled` | ✅ | 2 态（2026-11-25 确认） |
| 提供商分类（upstream type） | 无 | ✅ | `official / third-party`（官方/第三方，`app/data/model-providers.json`，2026-11-25 确认） |
| model family（模型系列） | 无 | ✅ | 品牌线（kimi/qwen/gpt/…），`app/data/model-families.json`，未命中归 `other`（2026-11-25 确认） |
| model tier（模型档位） | `high / medium / low` | ✅ | D-022 |
| model status | `active / disabled` | ✅ | 2 态（2026-11-25 确认） |
| model deprecated | `boolean`（models.dev 目录废弃标记） | ✅ | 由 models.dev 同步标记（2026-11-25 确认） |
| 模型「已接入」 | 模型 id ∈ 任一用户添加渠道 `supportedModels` 并集 | ✅ | 接入开关默认「已接入」（2026-11-25 确认） |

## 14. Prompt（prompt-registry）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| prompt source | `github / manual / internal` | ⚠️ | 待确认 |
| prompt status | `draft / published / archived` | ⚠️ | 待确认 |

## 15. 岗位交接（handover）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| handover type | `model-change / role-change` | ✅ | D-006 / D-026 |
| handover status | `pending / completed / failed` | ⚠️ | 待确认 |

## 16. Connector（外部 Agent 接入）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| connector session status | `active / completed` | ⚠️ | 待确认 |
| connector event status | `stored / routed` | ⚠️ | 待确认 |
| 事件分类 | `session.* / llm.* / tool.* / step.*` | ✅ | D-020 |
| 认领规则（排他/离线不解除/长期绑定/工具独占） | — | ✅ | D-033 |

---

# 第三部分：其他模块

## 17. 会议（meeting）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| meeting type | `weekly/board/daily/department/ad_hoc/one_on_one/project/emergency`（8 种） | ⚠️ | 待确认 |
| meeting status | `pending/active/paused/ended/archived` | ⚠️ | 待确认 |
| participant role | `host / participant / observer` | ⚠️ | 待确认 |
| participant type | `employee / agent` | ⚠️ | 待确认 |
| speaking mode | `free / ordered` | ⚠️ | 待确认 |
| 发言类型 | `opinion/question/agreement/disagreement/suggestion/conclusion/introduction/action_item`（8 类） | ⚠️ | 待确认 |

## 18. 消息中心（message-center）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| message type | `engineering_statistics / orchestration / system_alert` | ⚠️ | 待确认 |

## 19. 渠道（channel）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| channel type | `feishu / feishu-app` | ⚠️ | 待确认 |
| channel target | `group / user` | ⚠️ | 待确认 |
| delivery status | `success / failed / retrying` | ⚠️ | 待确认 |

## 20. 调度（scheduler）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| schedule type | `cron / interval` | ⚠️ | 待确认 |
| schedule status | `idle / running / paused / error` | ⚠️ | 待确认 |
| trigger type | `auto / manual` | ⚠️ | 待确认 |

## 21. 用量计费（system / usage_billing）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| （暂未发现枚举，额度周期双周期见 D-021） | — | ⚠️ | 待确认 |

## 22. LifeScript

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| （暂未扫描枚举） | — | ⚠️ | 待补扫 |

## 23. 共享 / 会话（chat）

| 事实 | 代码现状取值 | 状态 | 产品权威取值 / 来源 |
|---|---|---|---|
| chat type | `meeting / orchestration_session / task` | ⚠️ | 待确认 |
| chat role | `employee / agent / system` | ⚠️ | 待确认 |

---

## 使用说明

1. **逐条确认 ⚠️ 项**：产品负责人确认「代码现状取值」是否为产品权威取值；是则回填为 ✅，否则回填正确取值并标 🔶（进入修复）。
2. **🔶 项**：定义已在 `DECISIONS.md`，但代码未迁移，交由 `product-ui-consistency` 审计 skill 产出修复清单。
3. **本文件即真相源**：确认后，审计 skill 以本文件 + `DECISIONS.md` 为锚点做 diff。
