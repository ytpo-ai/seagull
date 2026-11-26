# Plan: <PLAN_NAME>

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-<NNNN>（全局唯一编号，从 `docs/plan/INDEX.md` 读取下一个） |
| 所属 Feature | [<FEATURE_NAME>](../feature/<MODULE>.md) |
| 需求管理 ID | <!-- 工程智能需求管理系统中的 ID，可选 --> |
| 所属项目 | <!-- 孵化项目 ID，可选 --> |
| Agent Name | <!-- 当前 harness：dsh / opencode，通过 shell 判断（$DSH_SHELL / $OPENCODE） --> |
| Agent Session | <!-- 产出该 plan 的 DSH/Agent session 标识，通过 shell 读取 $DSH_SESSION_ID 填入，可选 --> |
| 状态 | draft / approved / in-progress / done |
| 优先级 | low / medium / high / critical |
| 创建日期 | YYYY-MM-DD |

## 2. 背景

<!-- 为什么需要这个 plan？业务背景和驱动力 -->

## 3. 目标

<!-- 这个 plan 要达成什么？ -->

## 4. 执行步骤

<!-- 3-7 条可执行步骤 -->

1. [ ] 步骤 1
2. [ ] 步骤 2
3. [ ] 步骤 3

## 5. Requirement 拆解

<!-- 将 plan 拆解为可独立交付的 requirement -->
<!-- 编号从 docs/requirement/INDEX.md 取下一个全局唯一编号（REQ-<NNNN>），严禁模块内自增 -->

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-<NNNN> | <!-- 描述 --> | [链接](../requirement/REQ-<NNNN>_<BRIEF>.md) | draft |
| REQ-<NNNN> | <!-- 描述 --> | [链接](../requirement/REQ-<NNNN>_<BRIEF>.md) | draft |

## 6. 关键影响点

- **后端**：
- **前端**：
- **数据库**：
- **API**：
- **文档**：

## 7. 风险与依赖

<!-- 已知风险、外部依赖、前置条件 -->

## 8. 备注

<!-- 其他补充信息 -->
