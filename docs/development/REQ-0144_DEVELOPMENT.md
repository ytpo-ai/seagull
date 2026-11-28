# Development: REQ-0144_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0144_DEVELOPMENT |
| 关联 Requirement | [REQ-0144_ROCK_BOT_REFRESH_MODEL_CHANGE](../requirement/REQ-0144_ROCK_BOT_REFRESH_MODEL_CHANGE.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_BOT_REFRESH_AND_MODEL_CHANGE_PLAN](../plan/ROCK_BOT_REFRESH_AND_MODEL_CHANGE_PLAN.md) |
| Agent Name | dsh |
| Agent Session | session-c5d1174a-9432-4067-9802-53bda399196b |
| 开发日期 | 2026-11-26 |
| 状态 | 已完成 |

## 2. 实现摘要

Rock 端 bot 管理页补上「同步 + 模型变化提示 + 重新部署写新模型」，并在部署时支持从 bot 支持的协议中选择一个写入外部工具配置。

1. **同步按钮**：工具栏新增「同步」按钮（初版叫「刷新」），点击进入「正在同步…」提示条 + 完成后「同步完成/同步失败」Toast；触发 identity re-sync 并并发拉取 bots / installedTools / deployments / deployState。
2. **模型变化检测**：部署成功时把写入外部工具的模型记录到 `DeploymentRecord.deployedModel`；云端 bot 投影原始 `BotRow.modelId`（区别于显示名 `llm.model`）；`bot-card-state` 提供 `currentModelId`/`modelChanged` 纯函数；卡片对「已部署且模型已变」显示「模型已改变」提示 + 「重新部署」按钮；详情抽屉展示「已部署模型」字段与变化提示。
3. **重新部署写新模型**：`deployBot`（单 bot）在解析 checklist 前 re-sync identity，保证拿到新模型；`settleDeploy` 成功时回写 `deployedModel`，收敛「模型已变」状态。
4. **部署协议选择**：`LlmProxyChecklist` 新增 `wireProtocol`；`getLlmProxy`/`deployBot` 增加 `wireProtocol` 参数；部署确认弹窗用下拉（`Menu`）从 `bot.supportedProtocols` 选协议；`proxy.ts` 提供 `WireProtocol`/`isWireProtocol`/`defaultWireProtocol`（默认 `chat-completions` 优先）。
5. **隐藏批量部署**：工具栏「部署 bot」批量入口用 `SHOW_BATCH_DEPLOY: boolean = false` 临时隐藏（待批量部署支持逐 bot 选协议后恢复）。

## 3. 代码改动点

### Rock（`workspace/rock`，`@rock/rock-bot-manager`）

| 文件 | 改动说明 |
|------|----------|
| `src/types.ts` | `BotRow.modelId?`、`DeploymentRecord.deployedModel?`、`BotDeploymentRow.deployedModel?`、`WireProtocol`、`LlmProxyChecklist.wireProtocol` |
| `src/proxy.ts` | `WireProtocol` / `isWireProtocol` / `defaultWireProtocol`；`buildLlmProxyChecklist` 增加 `wireProtocol` 参数，`protocol` 显示名随之派生 |
| `src/unify.ts` | 云端 bot 投影原始 `modelId`（`BotModelInfo.model`） |
| `src/index.ts` | `getLlmProxy`/`deployBot`/`resolveDeployBot`/`requireDeployBot` 增加 `wireProtocol`；`deployBot` 前 `refreshIdentity()`；`listDeployableBots` 下发 `deployedModel`；`settleDeploy` 成功回写 `deployedModel` |
| `src/client/bot-card-state.ts` | `currentModelId()` / `modelChanged()`；`cardCtas()` 对「已部署且模型已变」返回 `['deploy']` |
| `src/client/RockBotManagerSection.tsx` | 同步按钮 + 同步反馈；部署确认弹窗协议下拉（`Menu`）；隐藏批量部署；卡片模型变化提示与「重新部署」入口 |
| `src/client/BotDetailDrawer.tsx` | 「已部署模型」字段 + 模型变化提示 |
| `src/client/wire-protocol.ts` | 客户端侧 `isWireProtocol` / `defaultWireProtocol`（与 host 同逻辑）+ `wireProtocolLabel` |
| `src/client/locales.ts` | 中英文案：`refresh`/`sync.*`/`modelChanged`/`deploy.protocol`/`detail.deployedModel` |
| `src/client/rock-bot-manager.module.css` | `.confirmProtocol` 等样式 |

### 测试

| 文件 | 改动说明 |
|------|----------|
| `tests/proxy.spec.ts` | `wireProtocol` / `defaultWireProtocol` / `isWireProtocol` 用例 |
| `tests/bot-card-state.client.spec.ts` | `modelChanged` / `currentModelId` / 重新部署动作用例 |
| `tests/bot-detail-drawer.client.spec.tsx` | 模型变化提示 + 已部署模型用例 |
| `tests/unify.spec.ts` | `modelId` 投影断言 |
| `tests/llm-proxy-fields.client.spec.tsx` | checklist 补 `wireProtocol` 字段 |

### 提交记录（Rock 仓库）

| Commit | 内容 |
|--------|------|
| `f2ddc05420` | 刷新按钮 + 模型变化提示 + 重新部署写新模型 |
| `9432f997db` | 刷新按钮改名为同步 |
| `33e8b13cc1` | 部署协议选择 + 隐藏批量部署 |
| `15ab950b79` | 协议选择从 SegmentedControl 改为 Pill |
| `30c6dcc1ae` | 协议选择改为 Menu 下拉 + 同步反馈 |

## 4. 验证结果

- [x] 单元测试通过（`rock-bot-manager` 10 文件、70 用例）
- [x] Lint / TypeCheck 通过（`tsc -b` host+client、`oxlint` 0 错误）
- [x] Typert 产物重建（`generate-typert.ts`）+ 运行时包重建（`pnpm --filter @rock/rock-bot-manager bundle`）
- 验证说明：`lib/index.js` / `lib/client.js` 已包含 `wireProtocol` / `sync.*` 等新代码。

## 5. 踩坑记录

- **SegmentedControl 在弹窗内展示不全且无法选择**：等宽分段 + 长协议标签被裁剪；改用 Pill 后仍不符合「select」预期，最终改为 `Menu`（`items`/`selectedId`/`onSelect`）下拉，与表单里的协议/工具选择同组件。
- **改了 Remote 表面后只重新生成 typert、未重打包运行时 JS**：`LlmProxyChecklist` 新增必填 `wireProtocol`、`getLlmProxy`/`deployBot` 新增参数后，仅跑 `generate-typert` 未跑 `bundle`，导致运行时 typert 客户端期望 `wireProtocol`、旧 host 包却未产出 → 详情页「LLM 代理」tab 反序列化失败（「无法生成 LLM 代理清单」）。修复：`pnpm --filter @rock/rock-bot-manager bundle` 重打包 `lib/index.js` / `lib/client.js`。
- **隐藏批量部署触发 `no-unnecessary-condition`**：`const SHOW_BATCH_DEPLOY = false` 被 oxlint 判定恒假；改为 `const SHOW_BATCH_DEPLOY: boolean = false` 显式标注类型。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
