# Plan: <PLAN_NAME>

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-<NNNN>（全局唯一编号，从 `docs/plan/_INDEX.md` 读取下一个） |
| 所属 Feature | [<FEATURE_NAME>](../feature/<MODULE>.md) |
| 所属项目 | <!-- 可填多个项目，用 + 分隔（如 Seagull + Rock），可选 --> |
| Agent Name | <!-- 当前 Agent 工具标识，用 agent-session-recording skill 获取 --> |
| Agent Session | <!-- 产出该 plan 的 会话标识（session id），用 agent-session-recording skill 获取，必填 --> |
| 关联 Commit | <!-- plan / requirement 创建提交 `<hash> <subject>`，必填（commit 后回填） --> |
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

## 5. 文件级实施指导

<!-- development 在独立 session 执行，不带 plan 会话上下文；此处给出逐文件改动说明，让 development 无需重读代码即可开工 -->

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `path/to/file` | <!-- 改什么、怎么改 --> | <!-- Schema/DTO/接口签名 --> | <!-- 如何验证 --> |

## 6. Requirement 拆解

<!-- 将 plan 拆解为可独立交付的 requirement -->
<!-- 编号从 docs/requirement/_INDEX.md 取下一个全局唯一编号（REQ-<NNNN>），严禁模块内自增 -->

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-<NNNN> | <!-- 描述 --> | [链接](../requirement/REQ-<NNNN>_<BRIEF>.md) | draft |
| REQ-<NNNN> | <!-- 描述 --> | [链接](../requirement/REQ-<NNNN>_<BRIEF>.md) | draft |

## 7. 关键影响点

- **后端**：
- **前端**：
- **数据库**：
- **API**：
- **文档**：

## 8. 风险与依赖

<!-- 已知风险、外部依赖、前置条件 -->

## 9. 备注

<!-- 其他补充信息 -->
