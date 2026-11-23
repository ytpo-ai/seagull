# Plan: Rock Bot 管理页对齐 Seagull 卡片布局 + Bot 详情抽屉

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / Bot 管理） |
| 需求管理 ID | REQ-0120 / REQ-0121 / REQ-0122 |
| 所属项目 | Rock（`workspace/rock`，`@rock/rock-bot-manager`）+ Rock 侧联动（`seagull-identity` / `rock-tasks`） |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-23 |

## 2. 背景

Seagull 侧「AgentBot 管理」已完成两轮 UI 收敛（`REQ-0116`~`REQ-0119`）：卡片改为「头像 + 名称 + 角色/职级 + 状态徽标 → 指标 chips → 描述/能力 → 主操作行 → footer（所属项目 + 「…」菜单）」，名称即详情入口，危险与次要操作收进「…」，并新增独立详情页展示基础信息。

Rock 侧 Bot 管理页（`@rock/rock-bot-manager` → `RockBotManagerSection`）仍是旧卡片：名称 + 来源 + 运行状态一行，模型/项目一行，然后把「执行工具 / 部署 / 调试 / LLM 代理 / 编辑 / 删除」六个按钮全部平铺在卡片底部，既违反「单卡可见操作 ≤ 3」的一致性要求，也无法容纳详情信息。

同时存在一个语义问题：Rock 对未显式绑定执行后端的 bot **默认回退 `codex`**（客户端表单默认值、`resolveBinding`、`seagull-identity.defaultToolType` 三处），导致「没绑过工具」与「绑定 codex」在 UI 上无法区分，用户也无法表达「先不绑定」。

## 3. 目标

1. **默认不绑定**：新建 bot 默认无执行后端；未绑定的 bot 在卡片与详情页显示「待绑定」，绑定语义贯穿 Host（`BotDefinition.tool` 可选）、identity（`toolBindingOf` 返回 `undefined`）、tasks（未绑定拒绝运行）三层，不再有任何 `codex` 隐式默认。
2. **卡片对齐 Seagull**：名片头（图标 + 可点击名称 + 角色 + 来源 Tag + 运行状态）、指标 chips（模型 / 执行工具 / 部署状态）、footer（所属项目 + 「…」菜单）。
3. **卡片只放待办动作**：未绑定 → 仅「待绑定」；已绑定未部署 → 「部署」+「调试」；已部署 → 无按钮；专属助理 → 无按钮。
4. **新增 Bot 详情抽屉**：展示基础信息、模型、执行与部署状态，并承载全部操作（换绑、部署/重新部署、调试、LLM 代理、编辑、删除）。
5. **专属助理例外**：不展示绑定/部署/调试/LLM 代理，卡片与详情页都只保留只读信息。

## 4. 执行步骤

1. [x] **绑定语义去默认**：`BotDefinition.tool` / `BotRow.tool` / `BotDeploymentRow.toolType` / `TaskBot.toolType` 改可选；`RockBotService.normalizeTool` 允许缺省；`resolveBinding` 与 `SeagullIdentityService.toolBindingOf` 不再回退 `codex`；`RockBotController` 新增 `rockBots/unbound` 错误码，`testBot` / `deployBot` 对未绑定 bot 返回可读错误；`rock-tasks.runTask` 在调网关前拦截未绑定 bot。
2. [x] **卡片视觉对齐**：新增 `.pageHeader`（标题 + 描述 + 右侧动作）、搜索框带图标、卡片名片头/指标 chips/footer 结构，全部走 `--dsw-*` token 与 `ui-primitives`。
3. [x] **卡片动作矩阵**：新增纯模块 `client/bot-card-state.ts`（`cardCtas` / `detailActions` / `bindLockedReason` / `isDeployable`），卡片与详情抽屉共用同一判定。
4. [x] **Bot 详情抽屉**：新增 `client/BotDetailDrawer.tsx`，复用既有右侧抽屉壳体（`.drawer`），分段展示基础信息 / 模型 / 执行与部署；底部为操作区。
5. [x] **表单与文案**：新建表单默认「待绑定」并支持清空绑定；补 `locales.ts` 中英文；执行器选择补 hint。
6. [x] **测试**：新增 `bot-card-state.spec.ts`、`bot-detail-drawer.client.spec.tsx`；更新 service / unify / form-drawer / identity 用例覆盖「未绑定」路径。
7. [x] **验证与文档**：`tsc -b`（client/host）、`vitest`（rock-bot-manager / seagull-identity / rock-tasks / subagent）、README 与 feature 追溯同步。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0120 | Bot 默认不绑定执行后端（绑定语义去 `codex` 默认） | [REQ-0120_BOT_UNBOUND_DEFAULT](../requirement/REQ-0120_BOT_UNBOUND_DEFAULT.md) | in-review |
| REQ-0121 | Rock Bot 卡片对齐 Seagull 布局 + 卡片动作矩阵 | [REQ-0121_ROCK_BOT_CARD_ALIGN](../requirement/REQ-0121_ROCK_BOT_CARD_ALIGN.md) | in-review |
| REQ-0122 | Rock Bot 详情抽屉（基础信息 + 全部操作，助理例外） | [REQ-0122_ROCK_BOT_DETAIL_DRAWER](../requirement/REQ-0122_ROCK_BOT_DETAIL_DRAWER.md) | in-review |

## 6. 关键影响点

- **前端（Rock）**：`rock-bot-manager` 面板（卡片、详情抽屉、表单、locales、CSS）；`rock-tasks` 执行对话框对未绑定 bot 置灰。
- **Host（Rock）**：`rock-bot-manager` Remote（`resolveBinding` / `resolveDebugBot` / `deployBot` / `testBot` / `listDeployableBots`）、`seagull-identity`（`toolBindingOf`、`defaultToolType` 可选）、`rock-tasks`（`runTask` 前置校验）。
- **数据库**：无；`bindings.json` 中已有的显式绑定保持原样，`bots.json` 中已有的 `tool` 保持原样，未绑定 bot 只是缺该字段。
- **API**：Remote 类型字段转可选，错误码新增 `rockBots/unbound`（typert 客户端产物重新生成）。
- **文档**：本 plan、REQ-0120~0122、`docs/feature/CONNECTOR.md` 追溯、`rock-bot-manager` README、`rock-app` README（委派回退描述）。

## 7. 风险与依赖

- **历史实例**：旧 `bots.json` 中已显式绑定 `codex` 的 bot 仍显示 `codex`（不做自动清空），只有从未绑定过的新/旧条目显示「待绑定」。
- **云端 bot 的绑定来源**：`seagull-identity` 的静态 `bindings` config 与 `defaultToolType` 仍可作为显式配置生效；不配置即未绑定，需要用户在执行器管理里绑定。
- **调试入口的变化**：卡片在「已部署」后不再提供调试；调试仍可在详情抽屉发起，行为不丢失。
- **typert 产物**：字段转可选会改变生成的 Remote 客户端类型，需在同一提交内重建。

## 8. 备注

- 详情形态选择右侧抽屉（Sheet）而非独立路由：Rock 面板是 `main` keyed slot，无前端路由，抽屉保留列表上下文且与既有 `BotFormDrawer` / `LlmProxyDrawer` 一致。
- 「调试」与「部署」在卡片上同条件（未部署才显示），已与用户确认。
- 「默认不绑定」对本地自定义 bot 与云端认领 bot 同时生效，专属助理本身不参与绑定。
