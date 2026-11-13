# 岗位交接机制（AGENT HANDOVER）技术设计

> 版本：v1（设计稿，未实施）
> 日期：2026-11-13
> 范围：agent 模型/角色变更时的记忆/经验交接
> 关联决策：`docs/product/DECISIONS.md` D-006 / D-012 / D-026；`docs/product/TEAM_AND_ROLE.md` §3.1（HR 职责）、§5（岗位交接）
> 关联文档：`docs/product/MEMORY.md`（记忆编排层元数据）· `docs/technical/AGENT_CONNECTOR_PROTOCOL.MD`

---

## 0. 定位与边界

区分两类变更（D-006）：

| 变更类型 | 是否交接 | 说明 |
|---|---|---|
| prompt / skill 升级 | ❌ | 正常能力进化，原 agent 继续 |
| **模型 / 角色改变** | ✅ | 岗位交接：新 agent 继承原 agent 的记忆/经验 |

交接的本质是「**身份资产转移**」：记忆/经验是 agent 的「身份资产」，模型/角色变了等于换岗，需要继承。

---

## 1. 交接范围（继承什么，D-026）

- **继承「记忆引用 + 评价元数据」**（Mongo 管理面，D-012），**不搬记忆内容**（内容在外部系统 Mem0）。
- 具体继承：
  1. 记忆引用（指向 Mem0 的记忆 ID）
  2. 评价元数据（考核分、记忆权重、provenance）
  3. skill 绑定（可选）

**不继承**：prompt（新角色应有新 prompt）、模型/渠道配置（这是触发交接的原因）、身份内核（新身份重新生成）。

---

## 2. 交接触发（D-026）

- **人在产品 UI 明确发起交接行为**（明确交接入口，选择原 agent + 新 agent + 原因）。
- HR 协助执行继承动作 + 生成交接记录。
- 不是系统全自动（避免误判模型/角色的正常调整 vs 真正换岗）。

---

## 3. 交接流程

```
1. 人在 UI 发起交接（选 fromAgentId、toAgentId、reason）
2. 校验：新 agent 存在；原 agent 有可继承的记忆引用
3. 继承：把原 agent 的记忆引用归属改为新 agent（或建立继承关系）
   —— Mem0 记忆内容不动，通过引用 ID 访问
4. 归档：原 agent 标记 superseded，记忆冻结（只读，不再写入）
5. 生成交接记录（AgentHandover）
```

> **在跑任务（已定案）**：交接只冻结「记忆 + 新任务」，正在执行中的任务继续由原 agent 完成，或由人在 UI 显式转移；**不做系统自动强转**（执行到一半的任务，上下文/中间产物都在原 agent 手里，强转制造脏状态）。

### 继承机制（关键）

```
交接前：agent A ──引用──► Mem0 记忆（agent_id = A）
交接后：agent B ──继承引用──► 同一批 Mem0 记忆（不搬数据）
        agent A ──归档──► 记忆冻结，status = superseded
查询时：agent B 的记忆检索 = 自己引用 + 继承引用
```

---

## 4. 数据模型

```ts
interface AgentHandover {
  id: string;
  fromAgentId: string;
  toAgentId: string;
  reason: 'model-change' | 'role-change';
  triggeredBy: string;             // 发起人（human）
  inherited: {
    memoryRefs: string[];          // 继承的记忆引用 ID
    evaluations: string[];         // 继承的评价元数据
    skills?: string[];             // 继承的 skill 绑定
  };
  status: 'pending' | 'completed' | 'failed';
  createdAt: string;
  completedAt?: string;
}
```

---

## 5. 与记忆编排层的衔接

| 记忆编排层组件 | 交接中的作用 |
|---|---|
| 记忆引用元数据（Mongo，D-012） | 记录「继承关系」：新 agent ← 原 agent 的 memoryRefs |
| 继承关系字段 | 查询时合并「自己引用 + 继承引用」 |
| 记忆冻结 | 原 agent 归档后，其记忆引用标记 `superseded`、只读 |
| 评价元数据 | 随交接转移到新 agent（作为新身份的「历史评价基线」） |

---

## 6. 缺口清单

| 能力 | 现状 | 缺口 |
|---|---|---|
| 交接触发 UI | 无 | agent 详情页「岗位交接」入口 |
| 继承机制 | 记忆编排层未实施 | 记忆引用继承 + 查询合并 |
| 归档 | agent 无 superseded 状态 | agent 生命周期增加「归档」态 |
| 交接记录 | 无 | `AgentHandover` 集合 + 交接历史展示 |
