# Requirement: REQ-0259 前端查询缓存失效统一治理

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0259 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md)（跨 AGENT_SKILL / AGENT_MODEL_CHANNEL / AGENT_TOOL / FOUNDATION_EMPLOYEE） |
| 所属 Plan | [FRONTEND_QUERY_CACHE_INVALIDATION_PLAN](../plan/FRONTEND_QUERY_CACHE_INVALIDATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-b6f22146-d246-447a-86b0-c5034f5626ee |
| 状态 | draft |
| 创建日期 | 2026-12-22 |
| 最后更新 | 2026-12-22 |

## 2. 需求描述

### 2.1 背景

前端存在一类系统性问题：写操作（同步/增删改）成功后，相关页面/抽屉仍展示旧缓存数据，需手动刷新页面。根因是「写操作 mutation 未 invalidate 全部相关查询」+「全局 `staleTime: 5 分钟`」+「同资源多 query key」。详见 Plan §2。

### 2.2 目标

建立统一「查询 key 常量 + 资源域失效工具」机制，所有 mutation 统一走资源域失效；收紧全局 `staleTime`，详情/编辑类查询显式重取，消除「新鲜缓存」造成的感知延迟。

### 2.3 验收条件

- [ ] 新增 `src/lib/queryKeys.ts`，含域分层 key 常量与 `invalidate.<domain>` 工具；全仓库 `useQuery` 使用 queryKeys 常量，`useMutation` 失效统一走 `invalidate.<domain>`。
- [ ] **症状 A**：同步 skill 后，重新打开 skill 详情立即显示新正文（不刷新页面）。
- [ ] **症状 B**：修改渠道（含添加模型）后，打开 bot 编辑，渠道下拉及模型数即时更新。
- [ ] **C1-C10 缺失失效补齐**：改模型→bot 编辑模型下拉；改工具→bot 编辑工具；改角色→bot 编辑/Skill 角色下拉；改员工→组织树；改渠道→模型页内部渠道筛选；改 skill→bot 编辑技能；改渠道→「已接入模型」统计；跑评估→HR 看板；任意写操作→仪表盘；列表页编辑→详情页，均无需手动刷新即可见最新。
- [ ] 全局 `staleTime` 由 5 分钟收紧为 60 秒；详情/编辑类查询（skill-detail、agent-detail）`staleTime: 0`。
- [ ] `pnpm build`（tsc + vite build）通过；关键链路手测无回归。

## 3. 技术方案摘要

见 [FRONTEND_QUERY_CACHE_INVALIDATION_PLAN.md](../plan/FRONTEND_QUERY_CACHE_INVALIDATION_PLAN.md) §5（query key 迁移映射表 + 逐文件改动点 + `queryKeys.ts` 契约）。

核心思路：react-query v3 的 `invalidateQueries(prefix)` 按「key 首段」前缀匹配，因此把同一资源域的全部 key 统一为同一首段（如 `providers` 域下 `'providers'` / `['providers','active']` / `['providers','internal-channels']`），则一次 `invalidateProviders()` 覆盖该域全部查询，从机制上杜绝漏失效。

### 影响范围

- **后端**：无
- **前端**：`app/frontend/src`（新增 `lib/queryKeys.ts` + 约 16 个文件改造）
- **数据库**：无
- **API**：无新增/变更

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0259_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 纯前端修复，不改 Agent 执行器代码（符合功能边界红线）。
- 已知缺失失效清单（A/B/C1-C10）见 Plan §9，作为验收比对基线。
