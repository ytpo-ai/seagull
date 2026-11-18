# Plan: ROCK_BOT_CARD_INFO_AND_INTERACTION_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-19 |

## 2. 背景

`rock-bot-manager` 的统一 bot 面板（REQ-0032，D-036）已上线，但卡片信息与交互仍有两类缺口：

1. **关键信息缺失**：卡片未显示「所属项目」；云端认领/专属助理 bot 的「模型」一律显示「云端管理」占位（`unify.ts` 的 `cloudRow` 不设 `llm`），看不到真实模型。
2. **交互与权限不完整**：
   - 云端 bot 的「重绑执行器」被禁用——`listBotsUnified()` 未把 `canRebind` 投影给云端 bot，与产品规则冲突。
   - 创建 / 删除 / 重绑失败静默（`submit` / `confirmDelete` / `rebind` 无失败分支）。
   - 本地自定义 bot 缺「编辑」入口（`updateBot` Remote 已存在但 UI 未暴露）。

产品已确认权限矩阵（2026-11-19 澄清）：

- 云端认领（claimed）：只读（不可编辑 name/role/llm、不可删除），**可重绑执行器**。
- 专属助理（assistant）：只读，**不可重绑执行器**。
- 本地自定义（local）：可编辑 name/role/llm、可删除、可重绑执行器。

## 3. 目标

1. 卡片补「所属项目」标签；云端 bot 显示真实「模型」（不再显示「云端管理」占位）。
2. 按确认的权限矩阵接上 `canRebind`：claimed=true、assistant=false。
3. 创建 / 删除 / 重绑失败均有可见反馈（Toast / in-place）。
4. 本地自定义 bot 增加「编辑」入口（复用 `updateBot`），云端保持只读。
5. 列表补搜索 / 来源筛选；对齐 UI.md 合规（provider 下拉 / CSS token 化 / disabledReason）。

## 4. 执行步骤

1. [ ] REQ-0083：Seagull `seat-claim` 下发 `model` + `projectId`；Rock `seagull-identity` 透传 → `unify` 投影到 `BotRow` → 卡片渲染「模型 + 所属项目」。
2. [ ] REQ-0084：`listBotsUnified()` 为云端 bot 投影 `canRebind`（claimed=true、assistant=false）。
3. [ ] REQ-0085：`submit` / `confirmDelete` / `rebind` 增加失败分支（Toast / in-place）。
4. [ ] REQ-0086：本地 bot 增加编辑弹窗（复用新增/编辑表单），调用 `updateBot`；云端不显示编辑。
5. [ ] REQ-0087：列表搜索 + 来源筛选（Pill / SegmentedControl）。
6. [ ] REQ-0088：UI 规则合规（provider 下拉 / CSS token 化 / disabledReason）。
7. [ ] 验证（Rock `build` / 测试 + Seagull 测试 + 手动 boot 观察）+ 文档 + 提交。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0083 | bot 卡片补「模型 / 所属项目」 | [REQ-0083_BOT_CARD_MODEL_PROJECT](../requirement/REQ-0083_BOT_CARD_MODEL_PROJECT.md) | draft |
| REQ-0084 | 云端 bot 重绑执行器规则 | [REQ-0084_CLOUD_BOT_REBIND_RULE](../requirement/REQ-0084_CLOUD_BOT_REBIND_RULE.md) | draft |
| REQ-0085 | bot 操作失败反馈 | [REQ-0085_BOT_ACTION_FAILURE_FEEDBACK](../requirement/REQ-0085_BOT_ACTION_FAILURE_FEEDBACK.md) | draft |
| REQ-0086 | 本地 bot 编辑入口 | [REQ-0086_LOCAL_BOT_EDIT](../requirement/REQ-0086_LOCAL_BOT_EDIT.md) | draft |
| REQ-0087 | bot 列表搜索 / 来源筛选 | [REQ-0087_BOT_LIST_SEARCH_FILTER](../requirement/REQ-0087_BOT_LIST_SEARCH_FILTER.md) | draft |
| REQ-0088 | UI 规则合规修复 | [REQ-0088_ROCK_BOT_UI_COMPLIANCE](../requirement/REQ-0088_ROCK_BOT_UI_COMPLIANCE.md) | draft |

## 6. 关键影响点

- **Seagull 后端（`app/backend/apps/agents`）**：`seat-claim.service.ts`（`SeatClaimInfo` / `AssistantInfo` 增加 `model` / `projectId`；`enrichList` / `listAssistants` 透传 `agent.model` / `agent.projectId`）。
- **Rock 仓库（`workspace/rock/packages/rock`）**：`seagull-identity`（types + 透传）、`rock-bot-manager`（`types.ts` / `unify.ts` / `index.ts` / `RockBotManagerSection.tsx` / `locales.ts` / CSS）。
- **文档**：`docs/feature/CONNECTOR.md` 追溯表 + 本 plan + 4 个 requirement。

## 7. 风险与依赖

- **项目名解析**：Seagull agents 服务无 Project model；方案为下发 `projectId`，由 Rock 复用 gateway `/projects`（同 `rock-tasks`）或 `rock-workspace` 项目镜像解析 name，需确认数据源一致。
- **模型字段口径**：`agent.model` 含 `provider` / `model` / `name`；卡片沿用 `provider / model` 展示，`model` 优先取可读 `name`、回退 `model`，实现时统一口径。
- **专属助理重绑锁定**：assistant `canRebind=false` 为本次产品确认；若后续要恢复 onboarding 后可重绑，再放开。
- **编辑入口范围**：仅本地 bot；编辑弹窗与新增弹窗共享表单，apiKey 回填需脱敏或留空，避免明文泄漏。

## 8. 备注

- 分支：Rock 仓库沿用 `rock/connector-client`；Seagull 后端改动在 `app/backend`；文档改动在 Seagull 仓库。
- UI 规范：`workspace/rock/docs/rules/UI.md`（复用 `ui-primitives` + `--dsw-*` token，禁裸 HTML）。
