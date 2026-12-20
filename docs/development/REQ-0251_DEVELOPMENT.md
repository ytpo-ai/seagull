# Development: REQ-0251_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0251_DEVELOPMENT |
| 关联 Requirement | [REQ-0251](../requirement/REQ-0251_REASONING_EFFORT_FOUR_LEVEL.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_MODEL_REASONING_LEVEL_PLAN](../plan/AGENT_MODEL_REASONING_LEVEL_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-17a52df3-6fac-4fd9-820b-a8d527e1bcac |
| 开发日期 | 2026-12-21 |
| 状态 | 已完成 |

## 2. 实现摘要

- bot 推理等级入口（编辑弹窗「默认推理等级」下拉）从 6 档收敛为 `low/medium/high/xhigh` 4 档，保留「跟随模型」选项。
- bot 详情页「基础信息 → 模型」新增只读「推理等级」字段；未启用 reasoning 或历史 `none/minimal` 值统一显示「跟随模型」。
- `AIModel['reasoning']['effort']` 类型与 JSON 导入校验白名单同步收敛为 4 档。
- 抽取共享工具 `components/agents/reasoning.ts`（档位常量、类型守卫、归一与展示函数），供编辑弹窗、详情页与 JSON 导入复用，避免多处硬编码档位不一致。
- 范围外未改：模型管理页 `Models.tsx` 的 Reasoning Effort 保持 6 档；后端 seat-claim / llm-proxy、rock 执行器未改。

## 3. 代码改动点

### 后端

无。

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/types/index.ts` | `AIModel['reasoning']['effort']` 收敛为 `'low' \| 'medium' \| 'high' \| 'xhigh'` |
| `app/frontend/src/components/agents/reasoning.ts`（新增） | 4 档常量 `REASONING_EFFORTS`、`isReasoningEffort`、`normalizeReasoningEffort`、`formatReasoningEffortLabel` |
| `app/frontend/src/components/agents/EditAgentModal.tsx` | 下拉档位数组收敛为 4 档；初始值与变更判断对历史 `none/minimal` 归一为「跟随模型」 |
| `app/frontend/src/components/agent-detail/BasicInfoTab.tsx` | 「模型」区块新增「推理等级」字段，展示值经归一（未启用 / 非 4 档 → 跟随模型） |
| `app/frontend/src/components/agents/agent-json.ts` | JSON 导入 effort 白名单收敛为 4 档，`none/minimal` 不写入 effort |
| `app/frontend/test/reasoning-effort.test.ts`（新增） | 覆盖 4 档常量、归一函数、详情页展示标签与 JSON 导入白名单 |

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 单元测试通过：`bun test app/frontend/test/reasoning-effort.test.ts`（4 pass）
- [x] TypeCheck 通过：`app/frontend` 下 `tsc --noEmit`
- [x] 构建通过：`app/frontend` 下 `npm run build`（`tsc && vite build`）
- [x] 功能验证说明（代码层面）：下拉仅渲染「跟随模型」+ 4 档；详情页新增「推理等级」字段，`none/minimal` 或未启用时返回「跟随模型」，4 档原样展示；`Models.tsx` 未改动仍为 6 档选项。
- 备注：`app/frontend/package.json` 无 lint 脚本，本次未执行前端 lint；后端未改动，未执行后端检查。

## 5. 踩坑记录

- `normalizeReasoningEffort` 初版返回类型含 `undefined`（因 `AIModel['reasoning']['effort']` 可选），导致 `useState<string>` 初始化类型报错；已将 `ReasoningEffort` 定义为 `NonNullable<NonNullable<AIModel['reasoning']>['effort']>` 修复。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
