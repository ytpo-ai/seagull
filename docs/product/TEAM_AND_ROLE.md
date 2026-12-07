# 团队与角色设计（TEAM & ROLE）

> 状态：✅ 已确认（2026-11-13）
> 关联：`POSITIONING.md`（定位）· `DECISIONS.md`（D-004~D-009）· `PENDING_DECISIONS.md`（P-003、P-004）

## 1. 团队结构：隐式团队，跟着项目走

- 结构：`全局 → 项目(Project) → Agent`，**不建显式的 Team 实体**。
- **全局 = 大团队**：实例内所有「人 + agent」的集合。
- **项目 = 子团队**：project 下的「agent + 人」。
- 记忆 scope（已确认，P-004）：`self` = agent 自身；`team` = 项目（子团队）；`org` = 全局（大团队 / 实例级）。`plan/meeting` 作为 scope 细化是旧思路，已废弃（scope 仅三级）。

## 2. 角色职级：4 级

| 职级 | 定位 | 能力/权限 | 对应角色（完整映射） |
|---|---|---|---|
| 高管 `core_kernel` | 决策/审批 | 高级权限；后续考虑下放部分审批权限 | `executive-lead`（CEO）、`human-resources-manager`（HR 总监） |
| 经理层 `manager` | 规划/监督 | 具备规划能力 | `product-manager`（产品经理）、`technical-architect`（资深产品技术Leader）、`software-architect`（软件架构师） |
| 执行层 `executor` | 任务执行 | 有长期记忆、**无规划能力** | `fullstack-engineer`、`devops-engineer`、`data-analyst`、`human-exclusive-assistant`（专属助理）、`management-assistant`、`administrative-assistant`、`marketing-strategist`、`system-builtin-agent`、`meeting-assistant`，以及设计师、测试 |
| 实习生 `intern` | 一次性任务 | **无长期记忆** | 临时拉起的外部 agent 工具（短生命周期） |

> **职级 ↔ 模型档位联动**：经理层（规划/决策，复杂度高）→ 相对高级模型；执行层（开发/测试，复杂度中）→ 常规模型；实习生（一次性，复杂度低）→ 低成本模型。与 `POSITIONING.md` §2.3「成本感知的模型路由」一致。

> **最终裁决（D-032）**：本 4 级能力模型为产品唯一真相；既有 `role-tier.ts` 的 3 级（`leadership/operations/temporary`）是旧代码实现，待迁移退役。
> **委托方向（已定案）**：上级对下级逐级委派，且**可越级**——`core_kernel` 可委派 `manager` / `executor` / `intern`；`manager` 可委派 `executor` / `intern`；`executor` 可委派 `intern`；同级不互派。

## 3. 两个特别角色

### 3.1 HR（总监）
- 职级：`core_kernel`
- 形态：**常驻 agent bot**
- 职责：
  - agent 创建、agent 执行考核、agent 岗位交接
  - 自动检测市场上火爆的 skill，搭配不同模型创建 agent
  - 周期性对 agent 的任务执行做考核，给出合理的模型配置建议

### 3.2 专属助理
- 职级：`executor`
- 分配给人类员工的助理级 agent
- 需在长期记忆 / 性格模式 / 语气表达上形成自己的风格

## 4. 外部 agent 工具的执行模型：以 seagull 角色执行

- 外部 agent 工具（Pi / OpenCode / Codex 等）是**执行引擎**，本身在 seagull 中没有独立身份。
- 它们**以某个 seagull agent 的角色**来执行任务，并继承该角色的：身份/角色上下文、模型/渠道（经 LLM Proxy）、记忆、skill。
- 典型协作流（plan → development → review 分开执行）：
  1. 架构师（经理层，高级模型）→ 外部工具产出 plan
  2. 工程师（执行层）→ 外部工具执行开发
  3. 测试（执行层）→ 外部工具执行验收

## 5. 岗位交接（Job Handover）

| 变更类型 | 是否交接 | 说明 |
|---|---|---|
| prompt / skill 升级 | ❌ 不交接 | 属于正常能力进化，原 agent 继续 |
| 模型 / 角色改变 | ✅ 交接 | 由**新 agent 继承原 agent 的记忆/经验** |

> **在跑任务（已定案）**：交接只冻结「记忆 + 新任务」，正在执行中的任务继续由原 agent 完成，或由人在 UI 显式转移；**不做系统自动强转**。

## 6. 人与 agent 的关系

- 人机协作入口**面向团队**：project 的人类员工皆可参与提交需求、验收、打分（非单一 lead，D-029）。

## 7. 待澄清

- 记忆 scope 映射确认：`self`=agent / `team`=项目 / `org`=全局（见 P-004）。
- 设计师、测试 是否作为正式 roleCode 纳入，还是仅作为执行层的能力标签（见 P-004）。
