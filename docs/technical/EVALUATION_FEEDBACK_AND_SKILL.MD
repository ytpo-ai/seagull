# 评价反馈与 Skill 总结（EVALUATION & SKILL）技术设计

> 版本：v1（设计稿，未实施）
> 日期：2026-11-13
> 范围：评价反馈闭环 + Skill 总结闭环
> 关联决策：`docs/product/DECISIONS.md` D-024 / D-025；`docs/product/TEAM_AND_ROLE.md` §3.1（HR 职责）
> 关联文档：`docs/technical/AGENT_CONNECTOR_PROTOCOL.MD`（事件来源）· `docs/product/MEMORY.md`（记忆权重回流）

---

## 0. 定位

把前面所有数据（SDK 事件 / usage / action-logs / 记忆）转成「改进力」的闭环。

```
执行轨迹（llm.usage / tool.call / step.complete / run.complete）
        │
        ▼
   ┌─────────────────────────────────────────────┐
   │ 评价（人类验收打分 + HR 周期性自动考核）          │
   └─────────────────────────────────────────────┘
        │ 产出三路反馈
        ├──→ ① agent 改进：模型配置建议 / prompt 建议（HR）
        ├──→ ② 记忆权重：哪条记忆被引用/有用 → 提权重
        └──→ ③ skill 权重：哪个 skill 有效 → 提/降权（第二版）

成功执行轨迹 ──► 提炼 ──► skill ──► 绑定 agent + 场景激活
```

---

## 1. 评价反馈（D-024）

### 1.1 评分主体

| 主体 | 方式 | 频率 | 数据来源 |
|---|---|---|---|
| 人类 | 任务验收打分（主观） | 每次验收 | 人工输入 |
| HR bot | 自动考核（客观） | 周期性（每日/每周） | `agent_run_scores` + `usage` + `action-logs` |

> 第一版先做 HR 自动考核（数据已回流，无需额外交互），人类打分复用已有能力。

**完成 = 被验收人接受（D-028）**：任务/需求的「完成」状态由命名的验收人（人 / 测试 / HR）接受才算完成，而非 agent 自报完成（借鉴 openrig `rig proof`「done means accepted」）。

### 1.2 评分维度（3 维）

| 维度 | 含义 | 数据来源 |
|---|---|---|
| **完成质量 quality** | 任务是否成功、输出是否达标 | `run.complete` 的 outcome + score |
| **成本效率 costEfficiency** | 是否用了合理档位模型（D-022）、成本是否在预期内 | `llm.usage` 的 cost + 档位路由结果 |
| **时间效率 timeEfficiency** | 时长是否在预期内 | `step.complete` / `run.complete` 时间戳差 |

综合分（建议权重，可调）：`overall = 0.5·quality + 0.3·costEfficiency + 0.2·timeEfficiency`。

### 1.3 数据模型

```ts
interface AgentRunEvaluation {
  runId: string;
  agentId: string;
  evaluator: 'human' | 'hr-bot';
  dimensions: {
    quality: number;          // 0-1
    costEfficiency: number;   // 0-1
    timeEfficiency: number;   // 0-1
  };
  overall: number;            // 0-1 加权
  feedback?: {
    modelSuggestion?: string;                          // ① 模型配置建议
    memoryWeightAdjust?: Array<{ memoryRefId: string; delta: number }>;  // ② 记忆权重
  };
  createdAt: string;
}
```

### 1.4 反馈三路（第一版做前两路）

| 路 | 内容 | 落地 |
|---|---|---|
| ① agent 改进 | HR 分析考核 → 模型配置建议（成本效率低→建议降档；完成质量低→建议升档/换模型） | 消息中心推给人 + 写入 agent 建议 |
| ② 记忆权重 | 记录「哪条记忆被引用 + 引用后 outcome 好/坏」→ 提/降权重 | 记忆编排层元数据（Mongo，D-012） |
| ③ skill 权重（第二版） | 哪个 skill 有效 | 待 skill 总结落地后连 |

---

## 2. Skill 总结（D-025）

### 2.1 skill 形态

复用现有 `docs/skill/*.md` markdown 体系（prompt 片段 + 工具调用序列 + 规则），遵循 `docs/rules/FEATURE.md` §3.3「代码负责路由，Skill 承载场景策略」。

### 2.2 数据模型

```ts
interface AgentSkill {
  id: string;
  name: string;
  status: 'candidate' | 'active' | 'deprecated';
  content: string;            // markdown（prompt + 工具序列 + 规则）
  provenance: {
    source: 'hr-synthesis' | 'manual';
    refRunIds?: string[];     // 提炼来源 run
  };
  bindings: string[];         // 绑定的 agentId
  metrics: { useCount: number; successRate: number };
  createdAt: string;
}
```

### 2.3 生命周期

```
candidate ──审核(HR/高管)──► active ──失效──► deprecated
    ▲                          │
    └── HR 从成功轨迹提炼       └── 绑定 agent + 场景激活
```

### 2.4 提炼流程

```
1. HR 周期扫描成功轨迹（tool.call 序列 + step 结果）
2. 聚类相似成功模式 → 生成 skill 草案（candidate）
3. 审核（HR/高管）→ active
4. 绑定 agent + 场景激活
5. 评价 skill 有效性 → 提/降权（③ skill 权重，第二版）
```

### 2.5 市场 skill 检测（远期）

- 第一版**不做**（依赖「agent 人才市场」远期愿景）。
- 但 skill 结构预留「可打包/可分发」余地（`id` 稳定、`provenance` 可溯源、`content` 自包含），未来 HR 可检测外部市场火爆 skill 并引入。

---

## 3. 与现有代码映射 + 缺口

| 能力 | 现状 | 缺口 |
|---|---|---|
| 评分 | `agent_run_scores` + `agent.performanceScore` 已有 | 3 维评分模型 + HR 自动考核任务 |
| 模型建议 | 无 | HR 考核 → 模型配置建议（结合 D-022 档位） |
| 记忆权重回流 | 记忆编排层设计（`MEMORY.md`，未实施） | 记忆引用/有用性追踪 + 权重调整 |
| skill 提炼 | `AgentSkillManager`/`skill-market` 已删 | 从执行轨迹提炼 skill + 生命周期管理 |

---

## 4. 落地顺序

| 阶段 | 内容 |
|---|---|
| P0 | HR 自动考核（3 维评分，复用 run_scores/usage/action-logs） |
| P1 | ① 模型配置建议 + ② 记忆权重回流 |
| P2 | skill 生命周期重建 + HR 周期提炼 |
| P3 | ③ skill 权重 + 市场检测（远期） |
