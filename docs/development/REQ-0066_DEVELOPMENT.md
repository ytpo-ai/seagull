# 开发记录：REQ-0066（状态机收敛 + 创建预分配 pending）

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0066_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

按复审决策 D1/D2 落地：`create()` 指定执行者时由「直接 in-progress」改为「预分配 → pending」（D2，移除「创建即执行」假象）；状态机以「需求 `pending→planning→planned→done`、任务 `pending→in-progress→awaiting-review→done`、blocked 旁路、continue 为动作」为准，并回填真相源 ENUMS §12 消除漂移（D1，保留 planning/planned/blocked）。

## 2. 代码改动点

### Seagull 后端

| 文件 | 改动 |
|---|---|
| `app/backend/.../work-queue/work-queue.service.ts` | `create()` 初始态恒 `pending`（任务指定执行者 = 预分配），保留 history action=assigned |

### 文档

| 文件 | 改动 |
|---|---|
| `docs/product/ENUMS_AND_STATES.md` | §12 工作队列状态从 🔶 修订为 ✅（8 态，需求/任务各自子集；continue 为动作非状态） |

## 3. 验证

- 后端新增「任务预分配 pending」「需求忽略 executorId」两用例，`work-queue.service.spec.ts` 26 → 28 测试通过。

## 4. 踩坑记录

- ENUMS §12 原先写「收敛 5 态（含 continue）」，与 REQ-001 保留 planning/planned/blocked 的实现冲突；按 D1 决策以「保留规划态 + continue 为动作」为准修订文档，而非强行删态。

## 5. 关联 Fix

（暂无）
