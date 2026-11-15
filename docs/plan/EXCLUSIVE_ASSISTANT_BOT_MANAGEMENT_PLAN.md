# Plan: EXCLUSIVE_ASSISTANT_BOT_MANAGEMENT_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [AGENT_MG](../feature/AGENT_MG.md)（Agent 管理 / 智能体页） |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-15 |

## 2. 背景

专属助理（`human-exclusive-assistant`）此前已实现「开户即自动生成并绑定」（CONNECTOR_REQ-012）。但存在以下缺口：

1. 专属助理生成时使用**全局默认配置**，未继承人类员工岗位，无法按岗位差异化。
2. Bot（智能体）管理中缺少「助理模版」能力：同一岗位无法沉淀一个可复用的助理模版 Bot。
3. 未绑定专属助理的员工在列表里没有「生成助理」入口，旧用户只能靠接口手动补绑。
4. 智能体页面文案仍为「Agent」，且 Agent 层级仍是旧 3 级（`leadership/operations/temporary`），与产品定义 4 级（`core_kernel/manager/executor/intern`，D-005/D-007/D-032）不符。
5. Agent Bot 列表缺少模糊搜索。

## 3. 目标

- 引入「岗位」（Position）概念，专属助理继承人类员工岗位；每个岗位至多一个「助理模版」Bot。
- 未绑定专属助理的员工在列表项可直接「生成助理」（按岗位）。
- 智能体页文案统一为 AgentBot，Agent 层级前后端一起迁移到 4 级，并支持模糊搜索。

## 4. 执行步骤

1. [ ] 新增岗位枚举 `Position`（与 EmployeeRole、4 级职级解耦），员工/Agent 落 `position` 字段，专属助理按岗位继承生成（含模版继承）。
2. [ ] 新增「助理模版」端点：专属助理角色 Bot 可设为某岗位模版，每岗位唯一。
3. [ ] 员工列表未绑定专属助理时展示「生成助理」按钮（按岗位）。
4. [ ] 智能体页 Agent 文案统一改为 AgentBot。
5. [ ] Agent tier 3→4 级迁移（后端字段 + 迁移脚本 + 前端筛选/徽章/表单）。
6. [ ] Agent Bot 页面添加模糊搜索框。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-006 | 专属助理岗位继承 + 助理模版 + 生成助理按钮 | [链接](../requirement/AGENT_MG_REQ-006_EXCLUSIVE_ASSISTANT_POSITION_TEMPLATE.md) | draft |
| REQ-007 | Agent tier 3→4 级迁移（前后端） | [链接](../requirement/AGENT_MG_REQ-007_AGENT_TIER_4_LEVEL.md) | draft |
| REQ-008 | 智能体页 AgentBot 文案 + 模糊搜索框 | [链接](../requirement/AGENT_MG_REQ-008_AGENTBOT_TEXT_SEARCH.md) | draft |

## 6. 关键影响点

- **后端**：`employee.schema/service`、`agent.schema/service/controller`、`role-tier.ts` 拆分、seed、迁移脚本。
- **前端**：`Agents.tsx`、`AgentDetail.tsx`、`components/agents/*`、`EmployeeManagement.tsx`、`Layout.tsx`、`services/*`、`types`。
- **数据库**：`employees.position`、`agents.position`、`agents.assistantTemplatePosition`（partial unique 索引）、`agents.tier` 值迁移。
- **API**：新增 `POST/DELETE /agents/:id/assistant-template`；Agent/Employee 返回新增 `position`。
- **文档**：feature 追溯表、development 记录。

## 7. 风险与依赖

- **岗位枚举取值是工作草案**（见 §8），需产品最终确认。
- **tier 迁移面大**：`role-tier.ts` 被 20 个文件引用；旧映射（专属助理→leadership、HR→operations）与 D-032 相反，迁移须按 **roleCode** 重算而非沿用旧值。
- **员工 tier 本次不迁移**：`Employee.tier`（3 级）与 `EmployeeRole` 保留现状；D-037 的 `admin/employee` 迁移属独立任务。
- 助理模版唯一性依赖 MongoDB partial unique 索引，需在 seed/启动时幂等创建。

## 8. 备注

岗位枚举工作草案（`Position`，与 EmployeeRole/4 级职级正交）：

```
management 管理层 · product 产品 · engineering 研发 · design 设计
operations 运营 · marketing 市场 · hr_admin 人事行政 · finance 财务
```
