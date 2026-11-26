# 任务管理模块审查与优化建议（Seagull + Rock）

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0220 |
| 所属 Feature | — |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 优先级 | — |
| 创建日期 | 2026-11-17 |

> 类型：产品/UI 审查报告 + 优化建议（上游文档，供后续拆解为 plan → requirement）
> 状态：✅ 初版审查完成；P0 已落地（2026-11-17 复审，见 §0）
> 日期：2026-11-16 初版 · 2026-11-17 复审
> 审查范围：任务创建下发流程、UI 合理性、数据完善度、功能完善度
> 关联：`docs/product/ENUMS_AND_STATES.md`（§12 工作队列真相源）· `docs/product/CONNECTOR_CLIENT_AND_GATEWAY.md` · `docs/feature/AGENT_RUNTIME.md` · `docs/feature/CONNECTOR.md` · `docs/technical/WORK_QUEUE.MD` · `docs/technical/EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD`

---

## 0. 复审记录（2026-11-17）

> 初版（2026-11-16）后，P0 与部分 P1/P2 已按 `TASK_MANAGEMENT_P0_PLAN.md`、`TASK_MANAGEMENT_EDIT_DELETE_PLAN.md`、`TASK_QUEUE_INTERACTION_EVENT_PLAN.md` 落地。本节为复审后的**最新状态**；§2–§6 为初版原文，其中行号已随代码变更失效，以本节为准。

### 0.1 已落地（复审确认 ✅）

| 项 | 对应初版 | 需求 / 落地 |
|---|---|---|
| 字段重命名 `acceptedBy`→`assignee`、`owner`→`executorId`，去掉「验收人/归属者」措辞 | §3.1 / P0-1 | REQ-0060（seagull + rock 已改） |
| `create()` 需求类型守卫：需求不分配执行 Bot、恒 `pending` | §3.2 / P0-2 | REQ-0061 |
| Rock `runTask` 执行失败不静默（`launchFailed` 上报） | §3.4 / P0-3 | REQ-0062（rock `0e9ffb9fa0`） |
| 状态收敛：`accepted/rejected` 并入 `done` + `resolution`，新增 `continue` 动作 | §5.1 | REQ-0057（in-progress，未完全收敛，见 §0.3） |
| 编辑（标题/描述/项目/负责人）+ 软删除 `cancelled` | §5.2 | REQ-0063 / REQ-0064 |
| 列表/详情补「执行者」展示；负责人/执行者显示 name | §2.1 | — |
| 创建向导对需求隐藏「任务分配」步骤；认领 Bot 展示 | §2.1 | — |
| 状态筛选按 type 对齐（任务/需求各自状态集） | §2.1 | c9be148 |

### 0.2 复审新增发现（初版未覆盖）

1. **「领取」必然失败（功能性 Bug）**：`WorkQueue.tsx` 调 `claim(item.id, me)` 不传 `roleTier`，后端 `canClaim()` 对空 tier 恒 false → ForbiddenException，需求领、任务领都 403。
2. **「领取」把人类 id 当 `executorId`**：`me`（人类员工）被写入任务执行者字段，而任务 `executorId` 语义应为 agent Bot，污染执行者数据。
3. **动作按钮未按当前用户权限 gate**：非 assignee 也见「验收通过/驳回」、非 executor 也见「提交验收」，点击必失败且无权限态。
4. **创建失败静默**：`CreateTaskModal.handleSubmit` 只有 `try/finally` 无 `catch`，接口报错被吞。

### 0.3 遗留问题（复审后仍 open）

| 优先级 | 问题 | 归类 / 来源 |
|---|---|---|
| P0 | claim 缺 `roleTier` → 403；claim 把人类 id 当 `executorId` | 功能 Bug（§0.2.1/2） |
| P0 | 动作按钮未按当前用户权限 gate | 功能/权限（§0.2.3） |
| P1 | 创建即 `in-progress` 无下发动作（「假象」仍在） | §3.3 未修 |
| P1 | 状态机与真相源仍漂移（schema 8 态含 `planning/planned/blocked`、无 `continue` 态） | ENUMS_AND_STATES §12 🔶 |
| P1 | 换 Bot（run）/ 交接（handoff）/ 阻塞（block）无 UI 入口；编辑不能改 `executorId` | §5.2 |
| P1 | 驳回无 reason 沉淀；`block()` 无阻塞原因 | §5.3 / §5.6 |
| P2 | WorkQueue.tsx UI 重写（原生控件/硬编码色值/useState 缓存/modal 当 Sheet/原始 id 与英文 action/无分页搜索排序/window.confirm/无权限态/创建无 catch） | §2.1 基本未修 |
| P2 | Rock `OverviewSection` loading/error 态、bot 名与状态本地化、工作记录 loading 文案 | §2.2 未修 |

---

## 1. 审查结论总览

任务管理模块当前处于「**字段命名 / 需求类型守卫等 P0 已收敛（见 §0.1），但两端 UI 仍停留在早期手写阶段，且任务分发「领取」链路存在功能性 Bug**」的状态。初版核心问题「负责人 / 执行 Bot」字段命名错位（`acceptedBy`/`owner`）已修复；复审后剩余核心问题：①「领取」因缺 `roleTier` 必然 403、并把人类 id 当 `executorId`（§0.2）；②两端 UI 均未落到各自的设计系统（shadcn / DSH primitives），观感与一致性差。

审查覆盖文件：

- Seagull 后端：`app/backend/apps/agents/src/modules/work-queue/`、`app/backend/apps/agents/src/modules/connectors/gateway/`、`app/backend/apps/agents/src/schemas/work-item.schema.ts`、`connector-session.schema.ts`、`connector-event.schema.ts`
- Seagull 前端：`app/frontend/src/pages/WorkQueue.tsx`、`app/frontend/src/services/workQueueService.ts`
- Rock：`workspace/rock/packages/rock/rock-tasks/src/`（`client/TasksSection.tsx`、`client/OverviewSection.tsx`、`client/locales.ts`、`index.ts`、`tasks.ts`、`work-records.ts`）

---

## 2. UI 合理性

### 2.1 Seagull 端（`app/frontend/src/pages/WorkQueue.tsx`）

**规范违反（对照 `docs/rules/UI.md`）——硬伤：**

| 问题 | 位置 | 违反规则 |
|---|---|---|
| 全页手写原生 `<select>` / `<button>` / `<input>` / `<textarea>`，未用 shadcn `Select` / `Button` / `Input` | 列表筛选 L196-211、新建弹窗 L631-705 | §1.2「禁止手写重复样式字符串，下拉统一用共享 Select」 |
| 硬编码色值 `text-gray-900` / `bg-white` / `bg-blue-600` / `text-gray-500` 等 | 几乎全页 | §1.3 / §6.5「禁止硬编码色值」→ **暗色模式完全失效** |
| 服务端数据全部塞 `useState`（items / projects / employees / bots / events） | L91-101、L528-535 | §5.1「一律走 react-query」 |
| 任务详情（信息 + 历史 + 事件 + 动作，远超 4 字段）用阻断式 `fixed inset-0` modal | L408、L615 | §3 判据二：复杂详情应走 **Sheet（抽屉）** |
| 新建两步向导（分步 + 多字段）同样用 modal | L615 | §3：复杂表单应走抽屉 |
| `项目：{item.projectId}` 直接展示原始 id | L445 | §4.6「有 name 显示 name」 |
| 无分页控件，`pageSize: 100` 写死 | L111 | 后端已支持分页但前端弃用 |

**产品细节问题：**

- **执行者（owner / 执行 Bot）在列表和详情里完全不可见**。列表行只显示 `负责人：{nameOf(item.acceptedBy)}`（L337-339），详情也只有负责人和项目（L444-445）。真正干活的 Bot 是谁，用户看不到。
- **历史时间线的 `action` 是英文原文**（`claimed` / `assigned` / `submitted`，L473），且 `from → to` 是原始 id 未映射成姓名，可读性差。
- **状态历史无「驳回理由 / 验收意见」**，只有状态流转。
- **创建失败无反馈**：`handleSubmit`（L592-609）只有 `try/finally`，没有 `catch`，接口报错被静默吞掉。
- **详情弹窗内动作后不刷新**：`TaskDetailModal` 的 `item` 是本地 state，动作成功只 `setItem(updated)`，不重新拉取；事件列表也不随动作更新。
- 空态只有「暂无条目」（L228），无引导、无权限态（§4.4 / §4.5 要求的三态/权限态）。

### 2.2 Rock 端（`workspace/rock/packages/rock/rock-tasks/src/client/`）

Rock 端整体遵守了 DSH primitives（`Button` / `Menu` / `Modal` / `Tag` / `StateDot` / `Toast`），比 seagull 端规范，但仍有问题：

- **`OverviewSection.tsx` 没有 loading / error 态**：只判断 `bots.length === 0` 显示空态（L60-61），加载中会先闪「暂无任务」，失败也显示「暂无任务」，误导性强。违反 Rock UI 规范 §1.4「loading / empty / error 三态」。
- **概览页 `botId` 和 `status` 直接显示原始值**：`<span>{bot.botId}</span>`（L68）、`{task.status}`（L77），既没映射 bot 名称，也没本地化状态文案。概览页是「认领了哪些 bot、谁在跑」的第一落点，却是一屏 id 和英文枚举。
- **`TasksSection.tsx` 工作记录面板 loading 文案错用**：`recordsLoading` 时显示 `t('load.failed')`（「加载任务失败」，L310），应为「加载中」。
- **工作记录只覆盖 `tool.call` / `tool.result`**（`work-records.ts` L16-41），不包含 `llm.usage` / `step.*` / `run.complete`，与 seagull 端事件丰富度不对齐；且 `tool.result` 的 `toolId` 取的是 `message.toolCallId`（内部 callId，非工具名），员工看到的是「工具结果 · call_xxx」这类无意义 id，信息质量低。

---

## 3. 任务创建下发流程（重点）

### 3.1 字段命名错位：`acceptedBy` 语义上是「负责人」，但字段名 / 内部命名误作「验收人」

产品已明确（2026-11-16 澄清）：**不需要独立的「验收人」角色，任务由「负责人」负责并验收**。因此当前 `acceptedBy` 字段的**语义是对的**（它存的就是负责人——人类员工），UI 也正确地标成了「负责人」（`TASK_MANAGEMENT_OPTIMIZE` 的「验收人 → 负责人」改名方向正确）；真正的问题在**命名**：

1. **字段名 `acceptedBy`（"被验收人"）误导**：它暗示存在一个独立验收角色，与「负责人」语义冲突。内部命名 `assertAcceptor` / `accept` / `reject` 同样把「负责人验收」说成了「验收人验收」。
2. **`owner` 字段命名同样错位**：`owner` 语义上存的是「执行 Bot」，但 "owner" 在直觉上更像「负责人 / 归属者」，两个字段的英文命名互相打架。

正确模型是**两个角色**：

- **负责人（人类员工）** = 当前 `acceptedBy`（需改名，建议 `assignee`），并承担「验收通过 / 驳回」的权限（`assertAcceptor` 相应改为 `assertAssignee` 等）。
- **执行 Bot** = 当前 `owner`（需改名，建议 `executorBotId`），并在列表 / 详情显式展示。

**建议**：同时重命名两个字段（后端 schema / DTO / service / controller + 前端 service / 页面 + rock projection），统一文案去掉「验收人」字样，验收权限落到「负责人」。执行 Bot 补展示。

### 3.2 一个明确 Bug：需求（requirement）也能「分配 Bot」并被推进 `in-progress`

`work-queue.service.ts` 的 `create()`（L42-70）：

```ts
const initialStatus = hasOwner ? 'in-progress' : 'pending';
```

**不看 type**。而需求（requirement）的合法状态是 `pending → planning → planned → done`，没有 `in-progress`。于是：新建「需求」→ 在 Step2 选了一个 Bot → 需求直接进入 `in-progress`，此后 `plan()` 要求 `planning → planned`，会因 `in-progress` 不在迁移表内而**抛冲突，需求被卡死**。

这同时暴露流程问题：**「新建任务」两步向导对需求类型不适用**——Step2「任务分配 / 选 Bot 执行」是任务（task）的事，需求应是「规划拆解」，而不是分配执行 Bot。当前弹窗对两种 type 用同一套流程。

### 3.3 「创建即执行」是假象，实际执行靠 Rock 端人工点「执行」

产品文档 `CONNECTOR_CLIENT_AND_GATEWAY.md §7.1` 描述「云端任务 → 反向推送 → 员工工作台 spawn 工具执行」。但当前实现：

- Seagull 创建时选了 Bot → 只是把状态设为 `in-progress`、写入 owner，**没有任何下发 / spawn 动作**。
- Rock 端靠 `GET /v1/connectors/gateway/tasks` **主动轮询**（`connector-gateway.controller.ts` L58-64、rock `index.ts` L201-222），不是「反向推送」。
- 真正的执行要员工在 Rock 上手动点「执行」，才走 `runTask → run + launchSession`。

所以「Seagull 里选 Bot 直接创建」给用户的预期是「任务已经下发执行了」，实际只是**预分配**，状态却已标成 `in-progress`，与事实不符。**状态与真实执行脱节**，且 30 分钟无人真正执行会被 `sweepStalled` 打回 pending。

### 3.4 Rock 端「执行成功」会误报

`rock-tasks/src/index.ts` 的 `runTask`（L93-99）：

```ts
const task = await this.assignTask(taskId, botId)   // 云端 run 接口
await this.launchSession(botId, task).catch(warn)   // 拉起会话失败只 warn
return task
```

`launchSession` 失败被静默吞掉，前端仍弹「任务已分配并进入执行中」的**成功 toast**（`TasksSection.tsx` L170），但真实执行根本没启动。任务停留在 `in-progress`，既没有会话、也没有工作记录，员工以为在跑、实际是死任务。

### 3.5 状态流转两端职责割裂

员工在 Rock 上执行完任务，**Rock 端没有「提交验收 / 驳回 / 继续」入口**（`TasksSection.tsx` 只有「执行」和「记录」）。员工得切回 Seagull 才能提交验收；而验收动作由「负责人」（当前 `acceptedBy` 字段）在 seagull 端做。两端各自缺一半动作，闭环断裂。

---

## 4. 数据完善度

| 项 | 现状 | 评价 |
|---|---|---|
| 任务核心字段 | title / description / type / status / owner / acceptedBy / projectId / history | 偏薄：无**优先级、截止时间、标签、验收标准、驳回理由** |
| 角色字段语义 | owner / acceptedBy 命名错位（负责人 / 执行 Bot 两角色，模型本身正确） | **硬伤（命名，非模型）**（见 3.1） |
| 事件 → 任务关联 | `connector_sessions.taskId` → `connector_events.taskId` → `GET /:id/events` 已打通 | ✅ 链路完整，但**展示太粗**（`eventSummary` 只给 toolId / 成功失败，看不到参数和结果内容） |
| 父子关系（需求 → 任务） | 后端有 `parentId` + `recomputeRequirementDone` | ❌ **前端无拆解 / 查看子任务入口**，`plan()` 前端传空 `planId`，父子关系纯后端摆设 |
| 历史（history） | 已存 from / to / action / at | ⚠️ UI 只显示英文 action + 原始 id，可读性差 |
| Rock 工作记录持久化 | JSONL 单文件 append，`linkSession` 只绑 launchSession 拉起的会话 | ⚠️ 无轮转 / 上限；员工在别处（Rock 原生会话）执行同一任务不回流；记录只覆盖 tool 事件 |
| 事件丰富度 | seagull 有 `session / llm / tool / step / run` 全量 | Rock 本地只留 tool 两类，两端数据面不对齐 |

---

## 5. 功能完善度

**缺失功能（按影响排序）：**

1. **需求 → 任务的规划拆解闭环**：能建需求、能 mark planned，但拆不出子任务、看不到子任务列表、无法在需求页管理子任务——「需求 / 任务两种条目」的产品设计（`WORK_QUEUE.MD`）只做了一半。
2. **任务编辑与生命周期管理**：无编辑（改标题 / 描述 / 负责人 / 执行 Bot）、无取消 / 删除、无任务搜索（title 模糊）；`handoff` 接口存在但 UI 无入口。
3. **验收理由与驳回理由**：`reject()` 不接受 reason，驳回没有任何理由沉淀，后续「继续」时执行方不知道为什么被打回。
4. **消息 / 通知联动**：分配、验收、驳回、阻塞均无消息中心联动（`message-center` 已就绪但未接入任务）。
5. **执行过程可观测性**：Rock 上点「执行」后无进度 / 轮数 / 当前步骤实时展示，只能手动点开「记录」看 tool 调用，没有「执行中」的实时心跳视图。
6. **阻塞原因记录**：`block()` 不接受阻塞原因，阻塞态不可解释。
7. **排序 / 优先级**：列表只能按 createdAt 倒序，无优先级、无截止时间排序。

---

## 6. 优化建议（按优先级）

> 本节为初版优先级；P0 三件已落地，剩余优先级以 §0.3 为准。

### P0（语义与可靠性，建议先修）

1. **重命名角色字段、统一语义（去掉「验收人」措辞）**：`acceptedBy` → 负责人（建议 `assignee`），`owner` → 执行 Bot（建议 `executorBotId`）；内部命名 `assertAcceptor` / `accept` / `reject` 同步改为「负责人验收」语义；验收权限落到负责人。前端 + rock projection 同步改名，`owner`（执行 Bot）在列表 / 详情补展示。
2. **修 `create()` 的类型漏洞**：`type === 'requirement'` 时禁止设置 owner / 禁止进入 `in-progress`，需求创建一律 `pending`；两步向导对需求类型隐藏「任务分配」步骤。
3. **Rock 执行失败不可静默**：`launchSession` 失败时 `runTask` 应回滚 / 返回失败，前端据实显示，不能「已分配」和「已执行」混为一谈。

### P1（流程闭环）

4. **Rock 端补「提交验收 / 继续」等状态动作**，或至少在任务卡片给出明确的「下一步该去哪操作」跳转提示，让两端闭环。
5. **补验收理由 / 驳回理由字段**，历史里可读。
6. **实现需求拆解 UI**（需求详情里拆子任务、看子任务进度），让父子模型落地。
7. **把「反向推送」做实或改名**：当前是轮询拉取 + 人工点执行，与产品文档「反向推送」不一致，需对齐实现或修订文档。

### P2（UI 与体验）

8. **Seagull 端重写 `WorkQueue.tsx`**：换 shadcn `Select` / `Button` / `Sheet` / `Table`，数据切 react-query，复杂详情 / 向导改抽屉，全部走语义 token（含暗色），补 loading / empty / error / permission 四态 + 分页。
9. **Rock 端补 `OverviewSection` 的 loading / error 态**，bot 名称与状态文案本地化，修工作记录 loading 文案错用。
10. **事件展示做结构化渲染**（工具名、参数摘要、结果 / 错误折叠），而不是一行 `toolId`。
11. **补任务编辑、搜索、优先级 / 截止时间、阻塞原因、通知联动**等补齐功能。

---

## 7. 下一步

- 初版 P0 已落地；**复审新增 2 项 P0（claim 缺 roleTier → 403、动作按钮权限 gate）需先修复**，建议拆解为新 plan（如 `TASK_MANAGEMENT_P0B_PLAN`）→ requirement。
- 剩余 P1/P2 按 §0.3 排期：P1 优先「创建即执行假象（下发/推送对齐）」「状态机收敛」「执行 Bot 生命周期（run/handoff/block UI）」「驳回/阻塞原因」。
- 涉及的状态机 / 字段语义调整，落地时需同步回填 `docs/product/ENUMS_AND_STATES.md` §12 与对应 feature 文档的需求追溯表。
