# Requirement: REQ-0251_REASONING_EFFORT_FOUR_LEVEL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0251 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_MODEL_REASONING_LEVEL_PLAN](../plan/AGENT_MODEL_REASONING_LEVEL_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-12038eb8-e77a-4258-9836-4d531bf19778 |
| 状态 | draft |
| 创建日期 | 2026-12-21 |
| 最后更新 | 2026-12-21 |

## 2. 需求描述

### 2.1 背景

REQ-0243 在 bot 编辑弹窗「模型设置」tab 提供「默认推理等级」下拉，档位为 6 档（`none/minimal/low/medium/high/xhigh`，另含「跟随模型」）。产品收敛口径：seagull 前端只暴露 `low/medium/high/xhigh` 4 档，去掉 `none/minimal` 两个档位，「跟随模型」保留。同时，bot 详情页「基础信息 → 模型」当前未展示推理等级档位，需补只读展示（原 REQ-0250 合并入本项）。

### 2.2 目标

1. bot 编辑弹窗「默认推理等级」下拉从 6 档收敛为 4 档（`low/medium/high/xhigh`），去掉 `none/minimal`。
2. bot 详情页「基础信息 → 模型」区块新增「推理等级」字段，只读展示当前档位；读到 `none/minimal`（历史数据 / 上游透传值）时归一为「跟随模型」。
3. 前端 `AIModel['reasoning']['effort']` 类型与 JSON 导入校验白名单同步收敛为 4 档。

### 2.3 验收条件

- [ ] 编辑弹窗「默认推理等级」下拉仅出现「跟随模型」+ `low/medium/high/xhigh`，不再出现 `none/minimal`。
- [ ] 详情页「基础信息 → 模型」出现「推理等级」字段。
- [ ] 选 `high` 保存后，详情页「推理等级」显示 `high`。
- [ ] 历史数据 / 上游值 `effort = none` 或 `minimal` 时，详情页显示「跟随模型」。
- [ ] 模型管理页 `Models.tsx` 的 Reasoning Effort 仍为 6 档（本次不改）。
- [ ] 前端类型检查 / 构建通过；无后端、API、数据库、rock 执行器改动。

## 3. 技术方案摘要

### 3.1 文件级指导说明

| 文件（修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/frontend/src/types/index.ts` | `AIModel['reasoning']['effort']` 从 6 档收敛为 4 档 | `effort?: 'low' \| 'medium' \| 'high' \| 'xhigh'` | 类型编译通过；全仓无残留 6 档 effort 字面量 |
| `app/frontend/src/components/agents/EditAgentModal.tsx` | `REASONING_EFFORTS` 数组收敛为 4 档（第 32 行）；下拉 `<option>` 渲染跟随数组，JSX 无需改 | `const REASONING_EFFORTS = ['low','medium','high','xhigh'] as const` | 下拉仅「跟随模型」+ 4 档 |
| `app/frontend/src/components/agent-detail/BasicInfoTab.tsx` | 「模型」Section 的 `<dl>` 新增 `<Field label="推理等级">`；展示归一：effort 非 4 档（none/minimal 等历史值）时显示「跟随模型」 | `const EFFORTS = ['low','medium','high','xhigh']; label = agent.model?.reasoning?.enabled && effort && EFFORTS.includes(effort) ? effort : '跟随模型'` | 详情页出现「推理等级」字段；历史 none/minimal 显示「跟随模型」；4 档正常显示 |
| `app/frontend/src/components/agents/agent-json.ts` | JSON 导入/导出校验 effort 白名单收敛为 4 档（none/minimal 不写入 effort） | 白名单 `['low','medium','high','xhigh']` | 导入含 none/minimal 的 JSON 时 effort 归一为空（语义等同「跟随模型」） |

### 影响范围

- **后端**：无
- **前端**：`types/index.ts`、`components/agents/EditAgentModal.tsx`、`components/agent-detail/BasicInfoTab.tsx`、`components/agents/agent-json.ts`
- **数据库**：无
- **API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0251_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 本需求为 PLAN-0302 的 enhance（4 档收敛 + 详情页展示，合并原 REQ-0250），沿用 plan 分支 `PLAN-0302/feat/agent-reasoning-level`，不新建 plan。
- 收敛范围**仅 seagull 前端 bot 推理等级入口**：模型管理页 `Models.tsx` 的 Reasoning Effort（模型库自身 reasoning 配置，属 MODEL_CHANNEL）保持 6 档不变。
- 后端 `seat-claim` / `llm-proxy` 与 rock 执行器的 effort 值域仍可接受 6 档（历史兼容）；前端展示层负责把 `none/minimal` 归一为「跟随模型」，不拦截后端/上游数据。
