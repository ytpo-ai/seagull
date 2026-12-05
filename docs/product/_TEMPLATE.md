# <2级功能> 产品设计（模板）

> 所属 1 级模块：`<module>`
> 状态：⚠️ 待确认 / ✅ 已确认
> 关联：`DECISIONS.md`（D-xxx）· `ENUMS_AND_STATES.md` · `docs/feature/<FEATURE>.md` · UI 描述 `docs/product/ui/<2级功能>.md`

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | `<2级功能>`（文件名即标识，如 `work-queue/task_list`） |
| 所属项目 | <!-- 可填多个项目，用 + 分隔（如 Seagull + Rock），可选 --> |
| Agent Name | <!-- 当前 Agent 工具标识，写入方式见 docs/skill/agent-session-recording.md --> |
| Agent Session | <!-- 产出/更新本文档的 会话标识（session id），写入方式见 docs/skill/agent-session-recording.md，可选 --> |
| 创建日期 | YYYY-MM-DD |
| 最后更新 | YYYY-MM-DD |

## 1. 定位

一句话：这个 2级功能是什么、为谁、解决什么问题。

## 2. 确定性事实（枚举 / 状态机 / 字段）

| 事实 | 权威取值 | 来源 | 状态 |
|---|---|---|---|
| （例）xxx 状态 | `a / b / c` | D-xxx 或 2026-11-15 确认 | ✅ |

## 3. 状态机 / 流转

（如有状态流转：`A → B → C`；标注终态、阻塞态、回退路径）

## 4. 边界与不做的事

- 本功能负责：…
- 本功能不负责：…（指向相邻 2级功能）

## 5. 关联

- feature 文档：`docs/feature/<FEATURE>.md`
- UI 描述：`docs/product/ui/<2级功能>.md`
- 决策：D-xxx
- 上下游：<相邻 2级功能>
