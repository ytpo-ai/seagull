# Development: REQ-0283_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0283_DEVELOPMENT |
| 关联 Requirement | [REQ-0283](../requirement/REQ-0283_OPENCODE_FRONTEND_DOCS_CLEANUP.md) |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md) |
| 所属 Plan | [OPENCODE_ACTIVE_TRIGGER_REMOVAL_PLAN](../plan/OPENCODE_ACTIVE_TRIGGER_REMOVAL_PLAN.md)（PLAN-0315） |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d33e84157ffeqtfJWFv4Rr5QLA |
| 开发日期 | 2026-12-31 |
| 状态 | 已完成 |

## 2. 实现摘要

按 REQ-0283 完成前端与文档的 opencode 遗留清理，作为 REQ-0282 后端清理的配套收尾：

1. **前端清理**：删除 opencode 专用任务页 `pages/AgentTaskRunner.tsx`（无路由/菜单引用，属孤立页面）；`agentService.ts` 移除 `executionChannel?: 'native' | 'opencode'`（两处）、`AgentRuntimeRun.executionData`、`AgentTaskInfo.serveId`；`Layout.tsx` 移除注释掉的 `Opencode` 历史菜单项。
2. **feature 文档更新**：`AGENT_RUNTIME.md` 将 OpenCode 章节/故障记录/相关条目标注「已移除：PLAN-0315」或退役，代码文件表移除 opencode engine 与 serve router 行，改列 `agent-budget-policy.service.ts`，并补充 PLAN-0315 / REQ-0282 / REQ-0283 需求追溯行；`AGENT_BOT.md` 更新 `config` / opencode 下线引用（TODO-007~009）。
3. **API 文档更新**：`AGENTS_API.md` 移除 `execute-with-opencode`、Multi-Serve / endpoint 优先级 / 取消中断 / `opencode-status` / OpenCode 审批等 opencode 端点说明，EI 同步补偿说明去掉 OpenCode 限定；`LEGACY_API.md` 将 `/ei/opencode/*`、opencode 绑定与任务同步端点标注「已退役（EI 服务已移除 + opencode 专线退役）」。
4. **TODO 收尾**：`docs/TODO.md` 的 TODO-003（opencode LLM 路由分支清理）与 TODO-009（移除 `config.execution` 解析）状态置为「已完成」，完成时间 2026-12-31。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/pages/AgentTaskRunner.tsx` | 删除（opencode 专用 SSE Runner 页面，无路由/菜单引用） |
| `app/frontend/src/services/agentService.ts` | 移除 `AgentRuntimeRun`/`AgentRunListItem` 的 `executionChannel`，移除 `AgentRuntimeRun.executionData` 与 `AgentTaskInfo.serveId` |
| `app/frontend/src/components/Layout.tsx` | 移除注释块中的 `Opencode`（`/rd-conversation`）历史菜单项 |

### 后端

无改动（由 REQ-0282 完成）。

### 数据库 / Schema

无。

## 4. 文档改动

| 文件 | 改动说明 |
|------|----------|
| `docs/feature/AGENT_RUNTIME.md` | OpenCode 章节/故障记录标注已移除；相关 plan/技术文档标注退役；代码文件表移除 opencode engine / serve router，改列 `agent-budget-policy.service.ts`；补充需求追溯行 |
| `docs/feature/AGENT_BOT.md` | 更新 `config` / opencode 下线引用与 TODO-007~009 说明；补充需求追溯行 |
| `docs/api/AGENTS_API.md` | 移除 opencode 端点与配置说明（execute-with-opencode、Multi-Serve、endpoint 解析、取消中断、opencode-status、OpenCode 审批），保留 EI 同步补偿说明 |
| `docs/api/LEGACY_API.md` | `EI 会话与项目管理` 下 opencode 端点标注已退役（PLAN-0315） |
| `docs/TODO.md` | TODO-003 / TODO-009 → 已完成（2026-12-31） |
| `docs/requirement/REQ-0283_OPENCODE_FRONTEND_DOCS_CLEANUP.md` | 验收项勾选、状态 → in-review、补充开发记录链接 |
| `docs/requirement/_INDEX.md` | REQ-0283 状态 → in-review、补充开发记录链接 |
| `docs/dailylog/day/2026-12-31.md` | 追加 REQ-0283 development 记录 |

## 5. 验证结果

- [x] 前端 `npm run build`（`tsc && vite build`）通过
- [ ] 前端 `npm run lint`：`app/frontend/package.json` 仅配置 `dev/build/preview`，未提供 lint 脚本（以 `tsc` 严格类型检查 + build 替代验证）
- [x] 全仓前端源码 `grep -ri opencode app/frontend/src` 仅剩非主动触发语义（执行器 skill 目录提示文案、skill metadata 占位示例），无 `AgentTaskRunner` / `executionChannel` / `serveId` 残留
- [ ] 功能验证通过（静态/构建验证，运行期由后续联调验证）
- 验证说明：
  - `npm run build`（`tsc && vite build`）输出 `✓ built in 4.10s`，无类型/构建错误；`app/frontend/package.json` 无 `lint` 脚本，故 lint 项以 tsc 严格检查替代记录。
  - 前端 `AgentTaskRunner.tsx` 删除前确认 `App.tsx` 路由与 `Layout.tsx` 菜单均无有效引用（仅历史注释），不影响其他页面构建。
  - `serveId` 已随 REQ-0282 从 `agent_tasks` schema 与 task API 响应移除，此次同步清理前端类型。

## 6. 踩坑记录

- `AgentTaskRunner.tsx` 并非 opencode 专有文件名，但页面内显式按 `config.execution.provider === 'opencode'` 过滤可选 Agent，属 opencode 专用页面；删除后未发现路由/菜单/测试引用。
- `docs/api/AGENTS_API.md` 中 OpenCode 说明分散在「Agent CRUD」「Agent Task」「Runtime 控制面」三处，需逐块清理；EI 同步补偿本身保留，仅去掉 OpenCode 限定词。

## 7. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

**关联文档**

- Plan：[OPENCODE_ACTIVE_TRIGGER_REMOVAL_PLAN](../plan/OPENCODE_ACTIVE_TRIGGER_REMOVAL_PLAN.md)
- Requirement：[REQ-0283_OPENCODE_FRONTEND_DOCS_CLEANUP](../requirement/REQ-0283_OPENCODE_FRONTEND_DOCS_CLEANUP.md)
