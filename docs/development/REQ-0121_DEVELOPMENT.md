# Development: REQ-0121（同批交付 REQ-0120 / REQ-0121 / REQ-0122）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0121（合并记录 REQ-0120 / REQ-0122） |
| 所属 Plan | [ROCK_BOT_MANAGER_UI_ALIGN_PLAN](../plan/ROCK_BOT_MANAGER_UI_ALIGN_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 仓库 | `workspace/rock`（`@rock/rock-bot-manager`、`@rock/seagull-identity`、`@rock/rock-tasks`） |
| 开发日期 | 2026-11-23 |
| 状态 | 已完成（待人工 UI 验收） |

## 2. 实现摘要

三个 requirement 是一条链路（绑定语义 → 卡片动作 → 详情抽屉），必须一起交付才能验收，故合并记录：

1. **绑定语义去掉 `codex` 隐式默认**：未绑定的 bot 在类型、服务、identity、tasks 四层都表达为「无执行后端」。
2. **卡片重构**：对齐 Seagull `AgentCard` 的名片结构，待办动作放在 footer 内、「…」菜单左侧，卡片只保留待办动作；失败信息上移到页面头部提示条。
3. **详情抽屉**：基础信息与 LLM 代理两个 Tab、宽 640px，全部操作在 footer；专属助理例外。
4. **交互收敛**：绑定工具改为弹窗内选择 + 确认；部署前二次确认，明确告知会改写工具配置并重启工具。

## 3. 代码改动点

### 3.1 `@rock/rock-bot-manager`（Host）

| 文件 | 改动 |
|------|------|
| `src/types.ts` | `BotDefinition.tool?`、`BotRow.tool?`、`BotDeploymentRow.toolType?`；`RemoteErrorDetailsMap` 新增 `rockBots/unbound` |
| `src/service.ts` | `normalizeTool(botId, tool)` 取代 `validTool`：缺省直接返回 `undefined`，提供则校验非空；`normalizeBot` 未绑定时不落 `tool` |
| `src/unify.ts` | `UnifiedBotsInput.bindingOf` 返回 `string \| undefined`；本地/云端行按需附带 `tool`；`resolveBotToolType` 对未绑定返回 `undefined` |
| `src/index.ts` | `IdentityLike.toolBindingOf` 返回 `string \| undefined`；`resolveBinding` 去掉 `?? 'codex'`；`resolveDebugBot` 改为 `DebugResolution`（`ok` / `unbound` / `unknown`）；`ResolvedDebugBot` 增加 `id`；新增 `requireDeployBot` 统一部署前置校验；`testBot` / `deployBot` 分别抛 `rockBots/unbound` / `rockBots/unknown` / `rockBots/invalid` |

### 3.2 `@rock/rock-bot-manager`（Client）

| 文件 | 改动 |
|------|------|
| `src/client/bot-card-state.ts`（新增） | 卡片与详情共用的动作矩阵：`supportsTools`、`boundToolType`、`cardCtas`、`detailActions`、`bindLockedReason`、`isDeployable`，以及 `BotDeployStatus` / `CardCta` / `DetailAction` 类型 |
| `src/client/BotDetailDrawer.tsx`（新增） | Bot 详情抽屉：页头（名称 + 来源 Tag + 运行状态）、基础信息 / 模型 / 执行与部署三段、底部操作区；`Field` 统一空值「—」 |
| `src/client/RockBotManagerSection.tsx` | 新增页头（标题 + 描述 + 部署/自定义 bot 按钮）、带图标搜索框；卡片改为名片头 + 指标 chips + 失败原因 + 待办动作 + footer（项目 + 「…」菜单）；新增 `detailId` / `cardMenu` / `debugStarting` 状态；未绑定时调试失败提示本地化 |
| `src/client/BotFormDrawer.tsx` | 执行工具选择支持「待绑定」初始态与「不绑定」清除；补 hint |
| `src/client/locales.ts` | 新增 `page.*` / `role.none` / `bind.pending` / `card.more` / `detail.*` / `debug.unbound` / `form.hint.tool` / `form.tool.clear`（中英双语） |
| `src/client/rock-bot-manager.module.css` | 新增页头、卡片名片头/头像/名称按钮/chips/footer、详情抽屉分段与字段样式 |

### 3.3 `@rock/seagull-identity`

| 文件 | 改动 |
|------|------|
| `src/service.ts` | `toolBindingOf` 返回 `ToolType \| undefined`；`SeagullIdentityOptions.defaultToolType` 改为可选 |
| `src/index.ts` | 删除 `DEFAULT_TOOL_TYPE` 常量；`defaultToolType` schema 不再给默认值；`cleanBot` 保留缺省 `tool` |

### 3.4 `@rock/rock-tasks`

| 文件 | 改动 |
|------|------|
| `src/types.ts` | `TaskBot.toolType?` |
| `src/index.ts` | `listBots` 按需附带 `toolType`；`resolveToolType` 返回 `string \| undefined`；`runTask` 在调用网关前拦截未绑定 bot（`rockTasks/launchFailed`）；`launchSession` 未绑定直接抛错 |
| `src/client/TasksSection.tsx` | 执行对话框：未绑定 bot 置灰并标注「待绑定」，已选 bot 未绑定时显示中性 Tag |
| `src/client/locales.ts` | 新增 `run.unbound`；调整 `run.noBot` 文案 |

### 3.5 测试

| 文件 | 覆盖 |
|------|------|
| `tests/bot-card-state.client.spec.ts`（新增，9 例） | 卡片动作矩阵、详情动作矩阵、助理例外、绑定锁、可部署判定 |
| `tests/bot-detail-drawer.client.spec.tsx`（新增，6 例） | 基础信息渲染、未绑定绑定入口、助理隐藏执行段/操作/Tab、已部署显示重新部署、代理 Tab 按需读取与失败态 |
| `tests/bind-tool-dialog.client.spec.tsx`（新增，4 例） | 工具列表与安装态、未安装禁用、仅可确认不同绑定、未绑定时可直接绑定 |
| `tests/llm-proxy-fields.client.spec.tsx`（由 drawer spec 迁移） | 代理字段值与逐项复制 |
| `tests/rock-bot-manager.spec.ts` | 新增「无绑定 bot 落盘不含 tool」 |
| `tests/unify.spec.ts` | 新增未绑定本地/云端行不含 tool、`resolveBotToolType` 未绑定返回 `undefined` |
| `tests/bot-form-drawer.client.spec.tsx` | 新增默认待绑定、清除绑定 |
| `packages/rock/seagull-identity/tests/seagull-identity.spec.ts` | 新增「无任何绑定配置时 `toolBindingOf` 返回 undefined」 |

## 4. 验证

| 命令 | 结果 |
|------|------|
| `pnpm exec tsc -b packages/rock/rock-bot-manager/tsconfig.json` | 通过 |
| `pnpm exec tsc -b packages/rock/rock-bot-manager/tsconfig.client.json` | 通过 |
| `pnpm exec tsc -b tsconfig.client.json`（全量 client） | 通过 |
| `pnpm exec vitest run packages/rock/rock-bot-manager` | 9 文件 / 53 用例通过 |
| `pnpm exec vitest run packages/rock/seagull-identity packages/rock/rock-tasks packages/subagent` | 57 文件 / 1105 用例通过 |

未执行：Rock Web 实机截图核对（当前运行的 Rock Web 需要 `dsh web` 打印的鉴权 URL，无法在会话内打开）；需在 Rock 工作台人工过一遍卡片、详情抽屉与明暗主题。

## 5. 踩坑记录

- **`exactOptionalPropertyTypes`**：字段改为 `?:` 后，测试里写 `{ ...bot, tool: undefined }` 会报错，必须用解构剔除（`const { tool: _tool, ...unbound } = bot`），产品代码里同样用「条件展开」而不是赋 `undefined`。
- **`@deepseek-ai/schemastery` 的字段默认可选**：配置 schema 里不需要 `.optional()`（该方法不存在），去掉 `.default()` 即为可选；最初照 zod 习惯加了 `.optional()` 导致类型报错。
- **`MenuItemButton` 的动作回调是 `onSelect`**，不是 `onClick`；`Menu` 的组件行需要自己维护 `open` 状态，`open={false}` 等于菜单永远打不开。
- **`--dsw-alias-label-error` 不是已定义 token**：本包与 `rock-tool-inventory`、`SettingsForm` 都用过它，实际一直没生效；本次统一改为 `--dsw-alias-state-error-primary` / `--dsw-alias-state-warn-label`。
- **`SegmentedTabs` 只有一个 Tab 时不该渲染**：助理与本地 bot 没有代理 Tab，Tab 栏整体隐藏，避免出现单段 tablist。
- **卡片状态对齐靠结构而不是高度**：一开始用固定 `height: 20px` 对齐名称行，但名称是 `size="sm"` 的 28px 按钮，仍会错位；改成「名称行（flex + 名称 + 来源/状态）」结构后由 `align-items: center` 自然对齐。
- **换绑按钮位置**：从抽屉 footer 移到「执行工具」字段内联，`detailActions` 里仍保留 `bind`，只是渲染位置变了；footer 判断仍按 `actions.length > 0`。
- **`BotRow.tool` 变可选后**，凡是 `row.tool.toolType` 的直接读取都要改成按需展开，`rock-tasks.listBots` 与部署列表的 `toolType` 都属于这类。

## 6. 后续

- 人工验收 Rock Web：卡片三种状态（待绑定 / 未部署 / 已部署）与专属助理卡片、详情抽屉的三段信息、明暗两主题。
- 若后续希望卡片保留调试入口（即使已部署），只需调整 `bot-card-state.ts` 的 `cardCtas` 一处。
