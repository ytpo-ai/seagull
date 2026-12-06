# 开发记录：REQ-0032_BOT_MGMT_UNIFIED

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0032_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

将 Rock「Agent Bot 管理」面板从「仅本地 bot」升级为「三来源统一清单 + 权限矩阵 + 锁定 + 工具联动」（D-036），并按 `workspace/rock/docs/rules/UI.md` 用 `ui-primitives` 重构面板 UI。

## 2. 代码改动点（Rock 仓库 `packages/rock/`）

| 文件 | 改动 |
|---|---|
| `rock-bot-manager/src/types.ts` | 新增 `BotSource`、`BotRow` 类型 |
| `rock-bot-manager/src/unify.ts` | 新增 `buildUnifiedBots()` 纯函数：聚合本地/认领/专属助理三来源 + 权限 |
| `rock-bot-manager/src/store.ts` | 新增 `BindingStore` / `JsonFileBindingStore`（认领 bot 绑定持久化 `.rock/bindings.json`） |
| `rock-bot-manager/src/service.ts` | `RockBotService` 增加 `getBinding` / `setBinding` 运行时认领绑定 |
| `rock-bot-manager/src/index.ts` | 新增 Remote：`listBotsUnified` / `installedTools` / `rebindBot`；新增 `bindingsPath` 配置 |
| `rock-bot-manager/src/client/*` | 面板重构：`Tag`（来源）/ `StateDot`（活跃）/ `Menu`（绑定）/ `Modal`（删除确认）/ `Toast`（反馈）/ `Input`（表单） |
| `seagull-identity/src/service.ts` + `index.ts` | `toolBindingOf` 优先读取 `rock-bot-manager` 的运行时认领绑定 |

## 3. 验证

- `vitest run`：rock-bot-manager 9/9、seagull-identity 4/4 通过。
- `tsc -b`（host + client）：0 错误。
- `oxlint`：0 错误。
- `generate-typert`：重新生成 Remote 类型。

## 4. 待办 / 限制

- 专属助理来源（assistant）当前为空，待 REQ-012 提供数据源后填充。
- 绑定下拉「未安装」标注已联动 `installedTools`；安装动作待 REQ-011 入职 skill。
