# 工作队列（WORK QUEUE）技术设计

> 版本：v2（状态机已落地，收敛为 7 态，以 `docs/product/ENUMS_AND_STATES.md` §12 为真相源）
> 日期：2026-11-13（初版）；2026-11-20 状态机收敛（新增 `bot-completed`）
> 范围：多 agent 协作的「义务」传递机制
> 关联决策：`docs/product/DECISIONS.md` D-028 / D-029 / D-030
> 关联文档：`docs/product/TEAM_AND_ROLE.md`（角色/职级）· `docs/technical/AGENT_CONNECTOR_PROTOCOL.MD`（事件）· `docs/technical/EVALUATION_FEEDBACK_AND_SKILL.MD`（验收）

---

## 0. 定位

- **不做 orchestration**（已删），工作队列承载多 agent 协作的「**义务传递**」。
- 借鉴 openrig「消息与工作分离」：**消息只告知，队列条目才产生义务**。inner-message（协作消息）继续负责「告知」，工作队列负责「必须有人做」的持久义务。

---

## 1. 核心概念

| 概念 | 含义 |
|---|---|
| **需求 requirement** | 待规划的工作项（需进一步规划才能执行） |
| **任务 task** | 规划后、清晰可执行的工作项 |
| **工作队列 work queue** | 承载需求 + 任务的持久队列（一个队列、两种条目） |

---

## 2. 协作流（plan-dev-review）

```
需求 (requirement) ──架构师/经理规划──► 任务 (task) ──工程师执行──► 验收 (accepted)
   「待规划」                            「可执行」                    （验收人接受，D-028）
```

- 1 个需求经规划**拆解为 1..N 个任务**（父子关系）。
- 需求/任务都是「durable obligation」：有 owner、历史、handoff、wake，扛得住 agent 忙 / 重启 / 交接。

---

## 3. 数据模型

```ts
interface WorkItem {
  id: string;
  type: 'requirement' | 'task';
  parentId?: string;            // task 指向所属 requirement
  title: string;
  description: string;
  status: WorkItemStatus;
  owner: string;                // 当前负责的 agent seat 或 human
  history: Array<{
    from: string;
    to: string;
    action: string;             // 'created' | 'handoff' | 'planned' | 'accepted' | ...
    at: string;
  }>;
  wakeAt?: string;              // 定时唤醒
  wakeEvent?: string;           // 事件唤醒（如某任务完成、某阻塞解除）
  planId?: string;              // 需求规划后的计划
  acceptedBy?: string;          // 验收人（D-028）
  projectId?: string;           // 归属项目（team scope）
  createdAt: string;
  updatedAt: string;
}

type WorkItemStatus =
  | 'pending'          // 需求：待规划；任务：待执行
  | 'in-progress'      // 任务：bot 执行中
  | 'bot-completed'    // 任务：bot 执行完成，待人工提交（run.complete 自动流转）
  | 'awaiting-review'  // 任务：已提交审核
  | 'blocked'          // 阻塞（旁路）
  | 'done'             // 终态：验收完成（resolution: accepted/rejected）
  | 'cancelled';       // 终态：软删除（默认列表隐藏）
```

---

## 4. 状态机

```
需求: pending →（规划拆解出任务）→（全部任务 done）→ done

任务: pending → in-progress → bot-completed → awaiting-review → done ✅
                                        └──► continue → in-progress
```

> **完成 = accepted**（验收人接受，D-028），不是 agent 自报完成。
> `in-progress → bot-completed` 由 bot 的 `run.complete` 事件自动流转（仅 Rock task-execution 场景）；`submit` 仅允许 `bot-completed → awaiting-review`。

---

## 5. 义务机制（借鉴 openrig 队列）

| 机制 | 说明 |
|---|---|
| **owner** | 每个条目有明确的当前负责者（agent seat / human） |
| **history** | handoff 历史（谁→谁、动作、时间），可追溯 |
| **handoff** | 义务交接（换 owner），如 `queue handoff <id> --to <seat>` |
| **wake** | 定时（`wakeAt`）+ 事件（`wakeEvent`）+ 阻塞解除（`blocked`） |

---

## 6. 与角色/职级的衔接

| 阶段 | 负责角色 | 动作 |
|---|---|---|
| 提交需求 | 人（project 成员，D-029）/ HR / stream | 需求入队（pending） |
| 规划 | 经理层（架构师/产品经理） | 领取需求 → planning → 拆出任务 |
| 执行 | 执行层（工程师等） | 领取任务 → in-progress |
| 验收 | 测试 / 人 / HR | awaiting-review → accepted/rejected |
| 监督 | HR | 周期性考核（D-024） |

---

## 7. 指派方式（已定案）

- **领取(pull)为主**：agent 主动领取符合条件的条目（需求由经理层领、任务由执行层领）。
- **强制指派兜底**：人 / HR 可强制指派 owner，覆盖领取。
- **停滞超时自动重派**：条目超 TTL 无人领 / owner 停滞 → 自动重派或告警（评审 S2「owner 停滞」失败模式）。

- 与 `AGENT_CONNECTOR_PROTOCOL.MD` 事件（`step.*` / `run.complete`）的联动：任务执行事件回流 → 更新队列状态。

---

## 8. 与 openrig 队列的对照

| 维度 | openrig 队列 | Seagull 工作队列 |
|---|---|---|
| 义务单元 | task（单一） | 需求 + 任务（两种条目） |
| 规划阶段 | 无显式区分 | 需求→任务（架构师规划） |
| 完成判定 | proof judges（验收） | 验收人接受（D-028） |
| 驱动 | 消息告知 + 队列义务 | inner-message 告知 + 工作队列义务 |
