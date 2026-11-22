# Plan: ROCK_TOOL_CONFIG_UNIFY_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / 执行器管理） |
| 需求管理 ID | REQ-0115 |
| 所属项目 | Rock（`workspace/rock`）+ Seagull（skill 同步） |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-22 |

## 2. 背景

Rock 对执行器（dsh / opencode / codex / pi / claude-code 等）的「配置编辑」目前只有 `url` + `token` 两个字段（REQ-0105 落地），远不够支撑检测与调试：

1. 没有「客户端类型」（界面客户端 GUI / TUI）——专属助理无法据此判断工具形态与安装需求。
2. 没有「根目录」与「启动命令」——检测和调试时每次都要重新探测，无法复用已知信息。
3. LLM 自动检测（`detect()`）只回 `installed / running / version`，检测中顺带发现的 clientType / 根目录 / 启动命令**没有回写**到配置文件和缓存，下次编辑表单仍是空的。

另一条独立痛点：部署 bot 时专属助理按 skill 用 bash 直接写 `../.rock/tool-connections.json`，但 `rock-tool-inventory` 只在启动时 `loadConnections()` 读一次，**写文件不刷新内存缓存**，运行中的 Rock 拿旧 token，必须重启才生效。

## 3. 目标

1. 统一执行器「配置编辑」：在 `ToolConnectionConfig` 增加 `clientType`（gui/tui，单选、可选）、`rootDir`、`configRootDir`（如 `~/.dsh`）、`startupCommand`，全部可选填，按工具情况使用。
2. LLM 自动检测发现的新字段（clientType/rootDir/configRootDir/startupCommand）**空位回填**进连接配置并持久化（内存 + 文件双写），不覆盖用户手填值。
3. 编辑弹窗打开时从缓存回填已知字段，保存时全字段落盘。
4. `connectionsPath` 加文件监听热加载：任何写文件路径（assistant bash / 手动编辑）都即时刷新内存，无需重启 Rock。

## 4. 执行步骤

1. [ ] **类型扩展**：`types.ts` 新增 `ToolClientType = 'gui' | 'tui'`；`ToolConnectionConfig` 扩展 `clientType?` / `rootDir?` / `configRootDir?` / `startupCommand?`。
2. [ ] **Host 归一化 + 回填 + 热加载**：`index.ts` 扩展 `setConnectionConfig` / `normalizeConnection`（新字段非空才保留、空清除）；`finalizeDetect` 把检测发现的 clientType/rootDir/configRootDir/startupCommand 空位回填进 `this.connections` 并 `persistConnections()`；加 chokidar 监听 `connectionsPath`（`ignoreInitial` + `awaitWriteFinish`），变更即 `loadConnections()`，fiber dispose 时 close。
3. [ ] **检测 prompt 扩展**：`detect.ts` 扩展 `detectPrompt`（输出新增 clientType/rootDir/configRootDir/startupCommand）与 `debugPrompt`（携带已配置字段）；新增 `parseDetectConnectionPatches` 纯函数。
4. [ ] **客户端 UI**：`ToolInventorySection.tsx` 的 `ConfigModal` 增加 clientType 下拉 + rootDir + configRootDir + startupCommand 输入；`openConfig` 全字段回填、`saveConfig` 全字段提交；`locales.ts` 补 i18n；`module.css` 补样式。
5. [ ] **skill 文档**：`docs/skill/rock-tool-detect.md` 回报格式补四字段；`rock-runner-*` 按需补「根目录 / 配置根目录 / 启动命令」检测点；需 sync 到 `agent_skills`。
6. [ ] **测试**：`detect.ts` 新增纯函数测试；`index.ts` 补 setConnectionConfig 新字段 / 检测空位回填 / chokidar 热加载（mock chokidar）测试。
7. [ ] **验证**：`pnpm --filter @rock/rock-tool-inventory test` + `typecheck` + `lint`。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0115 | 执行器统一配置编辑 + 检测回填 + 连接文件热加载 | [REQ-0115_ROCK_TOOL_CONFIG_UNIFY](../requirement/REQ-0115_ROCK_TOOL_CONFIG_UNIFY.md) | in-progress |

## 6. 关键影响点

- **Rock 仓库**：`@rock/rock-tool-inventory`（`types.ts` / `index.ts` / `detect.ts` / `client/ToolInventorySection.tsx` / `client/locales.ts` / `client/*.module.css` + 单测）+ `package.json`（新增 chokidar 依赖）。
- **Seagull 仓库**：`docs/skill/rock-tool-detect.md`（+ 按需 `rock-runner-*`）文案，需 sync 到 `agent_skills`。
- **读端**：`subagent-dsh-remote` / `subagent-opencode` 零改动（已通过 `connectionConfig(id)` 读内存缓存）。
- **数据库**：无。

## 7. 风险与依赖

- **chokidar 新增依赖**：需 `pnpm` 安装 + lockfile 更新；参照 `credentials-local` 的单文件监听模式（`awaitWriteFinish` 处理半写、`ready` 时 reconcile 竞态）。
- **自触发重载**：`setConnectionConfig` 写文件会触发自身 watcher → 重载幂等，无循环。
- **检测回填优先级**：已定「字段为空才回填、不覆盖手填」。
- **UI 下拉组件**：需确认 `@deepseek-ai/dsh-client-ui-primitives` 是否有现成 Select；无则按 UI 规范自写（复用 `--dsw-*` token + i18n）。
- **skill 同步**：检测 prompt 引用的 `rock-tool-detect` skill 文案变更后，必须 sync 到 `agent_skills`，否则专属助理检测时拿不到新回报格式。

## 8. 备注

- `clientType` 取值仅 `gui` / `tui` 单选（已与用户确认）。
- 检测回填策略：字段为空才回填，不覆盖手填（已与用户确认）。
- `setConnectionConfig` 已天然「内存 + 文件」双写，本需求只需扩展字段并让检测结果复用同一落盘路径。
