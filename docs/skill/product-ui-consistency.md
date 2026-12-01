---
name: product-ui-consistency
description: 产品-UI 一致性审计技能。按照 docs/rules/UI.md 规则检测页面 UI 设计实现和交互，输出按严重度分级（P0/P1/P2）的不一致清单。
metadata:
  author: opencode
  version: "1.1.0"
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

按照 `docs/rules/UI.md` 规则检测页面 UI 设计实现和交互。

## 1. 目标

以 `docs/rules/UI.md` 为检测准则，审计页面/组件的 UI 设计实现与交互是否符合规范，输出按严重度分级（P0/P1/P2）的不一致清单。

## 2. 执行方式

1. 读取 `docs/rules/UI.md` 全文作为检测规则。
2. 逐条对照目标页面/组件：
   - 结构：§1 列表页结构、§2 表格 vs 卡片、§3 弹窗/抽屉/独立页。
   - 交互：§4 交互规范。
   - 反偷懒清单：§5 数据展示 / 控件与选择 / 操作完整性 / 状态完整 / 数据管理 / 视觉。
   - 状态管理：§6；视觉一致性：§7。
3. 产品定义漂移（枚举/层级/状态机/字段）：按 §9 产品-UI 一致性审计执行。
4. 输出结构化清单，每项至少含：事实、真相源、实现现状、位置（file:line）、级别（P0/P1/P2）、修复建议。

## 3. 约束

- 真相源优先产品文档（`docs/product/`）与 `docs/rules/UI.md`，不是代码现状。
- 只产出不一致清单，不直接改实现；修复走 plan/fix 流程。
