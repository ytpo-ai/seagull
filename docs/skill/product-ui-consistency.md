---
name: product-ui-consistency
description: 产品-UI 一致性审计技能。以 docs/product 的产品定义为真相源，检查 UI/代码中的枚举、层级、状态机、字段与产品定义是否一致，输出按严重度分级（P0/P1/P2）的不一致清单。
metadata:
  author: opencode
  version: "1.0.0"
  language: zh-CN
  applies_to:
    - plan
    - fix
    - ui-audit
    - product-consistency
  tags:
    - product-truth-source
    - ui-consistency
    - enum-drift
    - state-machine
    - spec-diff
  capabilities:
    - enum-drift-detection
    - tier-state-consistency
    - product-spec-diff
    - traceability-gap-detection
  risk_level: low
---

# Product UI Consistency（产品-UI 一致性审计）

## 1. 目标

在产品定义（`docs/product/`）与 UI/代码实现之间做「漂移检测」：找出「产品说一套、界面/代码是另一套」的不一致点，输出可执行的不一致清单（精确到 file:line + 修复建议）。

核心价值：

- 把「产品定义」当作**契约**，像 Spec-Driven Development 一样校验实现，而不是靠人肉 review 才发现漂移。
- 把「UI 和产品规划不对齐」这种主观抱怨，转化为**可定位、可分级、可修复**的客观清单。

## 2. 三类不一致（先分类，再处理）

| 类别 | 定义 | 检测方式 | 本技能是否覆盖 |
|---|---|---|---|
| **A. 枚举/层级/状态机/字段** | 产品定义写死了取值（如「4 级 core_kernel/manager/executor/intern」），实现却用了另一套（如「3 级 leadership/operations/temporary」） | **确定性 diff**：产品文档取值 ↔ grep 代码枚举/常量/下拉选项 | ✅ 核心 |
| **B. 功能/流程** | 产品有某功能（如 onboarding 引导），UI 没有入口/面板 | **语义核对**：agent 读产品定义 vs UI 路由/面板/页面 | ✅ 覆盖 |
| **C. 审美/品味** | 视觉质量、间距、配色 | 归设计 skill（`web-design-guidelines` / `frontend-design` / DSH `dsh-client-ui-ux`） | ❌ 不覆盖 |

## 3. 真相源读取顺序（产品定义优先）

1. `docs/product/DECISIONS.md`（已决策 D-xxx，含显式枚举/层级/状态机的权威取值）。
2. `docs/product/POSITIONING.md`、`docs/product/` 下其余已确认文档。
3. `docs/feature/` 对应二级功能文档（功能边界 + 需求追溯）。
4. `docs/technical/`（技术契约：Schema/DTO 字段、状态机）。

只有当上述文档无法给出权威取值时，才判定为「产品定义缺失」，并在结果中标注（而不是把代码现状当真相源）。

## 4. 执行流程

### Step 1: 提取产品事实（契约清单）

从真相源提取「可对 UI/代码产生约束的事实」，每条含：事实名 + 权威取值 + 来源 doc。

> 示例：`agent tier` → `core_kernel / manager / executor / intern` ← `DECISIONS.md` D-005/D-007/D-032。

### Step 2: 定位实现

对每条事实，grep 定位代码/UI 中的对应实现：

- 枚举/类型定义（`type X = 'a' | 'b'`、`const Y = [...] as const`）。
- UI 常量（筛选选项、label map、badge map）。
- 表单/下拉（`<option>` / `Select` options）。
- 后端 schema（`@Prop({ enum: ... })`）、校验逻辑（`must be one of ...`）。

### Step 3: diff 判定

- 产品取值集合 == 实现取值集合 → 一致（记录为 ✅）。
- 存在「产品有、实现缺」或「实现有、产品无」或「取值集合完全不同」→ 不一致（按 §5 分级）。

### Step 4: 归类与分级

按 §5 严重度分级，并区分「A 枚举漂移 / B 功能缺失」。

### Step 5: 输出不一致清单

按 §6 输出契约产出结构化清单。

## 5. 严重度分级

| 级别 | 含义 | 典型情形 |
|---|---|---|
| **P0** | 用户直接看到/被误导，或根因定义 | 筛选/表单下拉用了旧枚举；根枚举常量定义错误 |
| **P1** | 数据面/契约不一致，间接影响 | 类型定义、schema、校验文案、跨服务契约字段 |
| **P2** | 文案/命名/一致性瑕疵 | 标签错别字、同一概念两处中文名不一致 |

## 6. 输出契约（必须覆盖）

每次审计输出一份清单，每项至少含：

1. `事实`: 产品事实名（如 `agent tier`）。
2. `真相源`: 权威取值 + 来源 doc（如 `core_kernel/manager/executor/intern ← D-032`）。
3. `实现现状`: 代码里的实际取值/表现。
4. `位置`: 精确到 file:line（可多条）。
5. `级别`: P0 / P1 / P2。
6. `修复建议`: 一句话，指向该改哪、改成什么。

统一格式：

```text
事实: agent tier
真相源: core_kernel/manager/executor/intern（DECISIONS.md D-032）
实现现状: 前端筛选/创建表单仍为 leadership/operations/temporary（3 级）
位置: app/frontend/src/components/agents/constants.ts:10-15
      app/frontend/src/components/agents/CreateAgentModal.tsx:244-246
级别: P0
修复建议: 前端 tier 枚举迁至 4 级能力模型，筛选/表单同步 4 个取值
```

## 7. 约束

- **真相源是产品文档，不是代码现状**：不得因为「代码里就是 3 级」而把 3 级当正确答案。
- **A 类优先机械化**：枚举/层级/状态机用 grep + 取值集合 diff；禁止靠印象判断。
- **不修代码**：本技能只产出不一致清单，不直接改实现；修复走 plan/fix 流程。
- **产物可追踪**：审计清单可落盘为 fix 清单（`docs/issue/`）或 plan 的 requirement 拆解输入。
- 发现「产品定义缺失」（文档没写死取值）时，标注为前置缺口，先补产品文档再审计。

## 8. 示例（精简）

```text
事实: agent tier
真相源: core_kernel/manager/executor/intern（DECISIONS.md D-032）
实现现状: 前端筛选 3 级 + 创建表单 3 级 + 后端 role-tier.ts 3 级
位置: app/frontend/src/components/agents/constants.ts:10-15（还含「零时工/临时工」错别字）
      app/frontend/src/components/agents/CreateAgentModal.tsx:244-246
      app/backend/src/shared/role-tier.ts:1
级别: P0
修复建议: 统一迁至 4 级能力模型；role-tier.ts 为待迁移旧实现（D-032 已标记）
```
