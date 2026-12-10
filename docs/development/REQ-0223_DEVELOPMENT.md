# Development: REQ-0223 规则文档回退协议更新

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0223 |
| 所属 Plan | PLAN-0294 |
| 所属 Feature | WORK_QUEUE（规则/流程规范，跨 docs） |
| Agent Name | dsh |
| Agent Session | — |
| 创建日期 | 2026-12-11 |

## 2. 实现摘要

统一「集中编号优先 + 文件回退」协议，覆盖以下文档：

1. `docs/rules/REQUIREMENT.md` §全局编号规则：优先 `builtin.work.number.reserve`（按绑定项目），无工具回退 `_INDEX.md` max+1（best-effort + merge 兜底去重）。
2. `docs/rules/PLAN.md` §1 + §2.2 step 2/8：plan 与 requirement 编号分配两条路径口径。
3. `docs/rules/GIT_WORKFLOW.MD` §1.2「编号分配」两条路径 + §5.1 周期图更新。
4. 根 `AGENTS.md` 职责三新增「编号分配」一条。
5. `docs/plan/_INDEX.md`、`docs/requirement/_INDEX.md` 头部改为「可追溯镜像」说明。
6. `app/data/seed/skills/seagull-bot-rd-worker.md` §3「文档登记」改为优先 number.reserve + 回退；§4.4 工具表加 `builtin.work.number.reserve`。

## 3. 测试结果

- 纯文档/规则改动，无代码，无需运行测试。
- 交叉引用链接与现有文档结构一致。

## 4. 关键文件

- `docs/rules/REQUIREMENT.md`、`docs/rules/PLAN.md`、`docs/rules/GIT_WORKFLOW.MD`、`AGENTS.md`（根）。
- `docs/plan/_INDEX.md`、`docs/requirement/_INDEX.md`。
- `app/data/seed/skills/seagull-bot-rd-worker.md`。

## 5. 遗留/注意事项

- `seagull-bot-rd-worker.md` 属 seed skill，改的是源文件；已部署 bot 需重新同步（检测 → 同步）才会拿到新版指导。
- `docs/rules/INDEX.md` §1 主题描述未改（原描述仍准确，本 REQ 标记为可选微调，未做）。
