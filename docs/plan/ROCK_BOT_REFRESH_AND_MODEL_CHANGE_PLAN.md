# Plan: Rock Bot 管理页刷新 + 模型变化提示与重新部署

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | ROCK_BOT_REFRESH_AND_MODEL_CHANGE_PLAN（文件名即标识） |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / Bot 管理） |
| 需求管理 ID | REQ-0144 |
| 所属项目 | Rock（`workspace/rock`，`@rock/rock-bot-manager`） |
| Agent Session | session-c5d1174a-9432-4067-9802-53bda399196b |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-26 |

## 2. 背景

Rock 端 bot 管理页不会自动刷新：Seagull 上修改 bot（尤其是模型）后，Rock 侧仍显示旧数据，且管理页没有刷新按钮，用户无法手动触发重新拉取。

同时，部署记录 `DeploymentRecord`（`deployments.json`）只存 `toolType/status/updatedAt/error`，没有记录「当时部署的模型」，因此即使刷新后拿到新模型，也无法判断「当前模型」与「已部署到外部工具的模型」是否一致。

最后，单 bot 的 `deployBot()` 在解析目标 bot 的 checklist 前不同步 identity，可能拿到旧模型；且部署成功后不回写「已部署模型」，导致「模型已变」状态无法收敛。

## 3. 目标

1. **刷新按钮**：Rock bot 管理页工具栏加「刷新」按钮，重新拉取 bot 列表（触发 identity re-sync）与部署状态。
2. **模型变化检测**：部署成功时把写入外部工具的模型（`modelId`）记录进部署记录；下发到前端后，与 bot 当前模型比对，命中「已部署且模型已变」。
3. **卡片提示 + 重新部署入口**：卡片上对「模型已变」的 bot 展示「模型已改变」提示，并提供「重新部署」按钮；详情抽屉同步展示「已部署模型」与变化提示。
4. **重新部署写新模型**：`deployBot()`（单 bot 路径）在解析 checklist 前 re-sync identity，保证把新模型写进外部工具配置；成功后回写 `deployedModel`。

## 4. 执行步骤

1. [ ] **数据层（Rock host）**：`types.ts` 给 `DeploymentRecord`/`BotDeploymentRow` 加 `deployedModel?`、给 `BotRow` 加 `modelId?`；`unify.ts` 为云端 bot 投影原始 `modelId`（`BotModelInfo.model`）；`index.ts` 的 `listDeployableBots` 下发 `deployedModel`，`settleDeploy` 成功时写入 `deployedModel = checklist.modelId`，`deployBot` 部署前 re-sync identity。
2. [ ] **判定层（Rock client）**：`bot-card-state.ts` 加 `currentModelId()`/`modelChanged()` 纯函数；`cardCtas()` 在「已部署且模型已变」时返回 `['deploy']`（重新部署）。
3. [ ] **刷新按钮**：`RockBotManagerSection.tsx` 工具栏加「刷新」按钮，调 `refresh()` + `refreshDeployments()`。
4. [ ] **卡片提示 + 重新部署入口**：卡片 chips 区加「模型已改变」warning 提示；已部署且模型已变时显示「重新部署」按钮；`BotDetailDrawer.tsx` 部署状态区补「已部署模型」字段与变化提示；`locales.ts`（en/zh）与 `rock-bot-manager.module.css` 补文案/样式。
5. [ ] **验证与文档**：Rock `rock-bot-manager` 测试 + typecheck + lint + typert 产物重建；更新 `docs/feature/CONNECTOR.md` 追溯、`docs/requirement/INDEX.md`。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0144 | Rock bot 管理页刷新 + 模型变化提示 + 重新部署写新模型 | [REQ-0144_ROCK_BOT_REFRESH_MODEL_CHANGE](../requirement/REQ-0144_ROCK_BOT_REFRESH_MODEL_CHANGE.md) | in-progress |

## 6. 关键影响点

- **Rock 仓库**：`@rock/rock-bot-manager`（`types.ts` / `unify.ts` / `index.ts` / `client/bot-card-state.ts` / `client/RockBotManagerSection.tsx` / `client/BotDetailDrawer.tsx` / `client/locales.ts` / `client/rock-bot-manager.module.css` + 单测）。`types.ts` 变更需重建 typert 客户端产物。
- **Seagull 仓库**：仅文档（plan / requirement / INDEX / CONNECTOR 追溯），无后端改动。
- **数据库**：无（部署状态继续落 Rock 本地 JSON `deployments.json`）。
- **API**：`listBotsUnified` / `listDeployableBots` 返回类型新增可选字段（纯新增，兼容历史数据）。

## 7. 风险与依赖

- **历史 `deployments.json` 缺 `deployedModel`**：按「未知已部署模型」处理（`deployedModel === undefined` 不触发变化提示），避免升级后误报。
- **云端 bot 显示名 vs 原始模型 id**：`BotRow.llm.model` 是显示名（`name ?? model`），比对必须用新增的 `BotRow.modelId`（原始 id），避免 name/model 不一致导致误判。
- **单 bot 部署旧模型**：`deployBot` 此前不同步 identity；需在解析 checklist 前 re-sync，否则「重新部署」仍写旧模型。
- **typert 产物**：`types.ts` 字段新增会改变 Remote 客户端类型，需在同一提交内重建。
- **本地 bot 不可部署**（`getLlmProxy` 返回 `null`）：模型变化检测仅对云端 bot（claimed）生效，符合现状。

## 8. 备注

- 部署会话由**专属助理**发起（`seagull-cloud/seagull-relay` + 助理 `agentId`），被部署 bot 只是目标对象，其 checklist 被塞进 prompt；本方案不动助理会话本身。
- 「模型已变」判定仅当 `status === 'deployed'` 且 `deployedModel` 与当前 `modelId` 均存在且不同时命中。
