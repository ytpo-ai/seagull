# Requirement: REQ-0115_ROCK_TOOL_CONFIG_UNIFY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0115 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / 执行器管理） |
| 所属 Plan | [ROCK_TOOL_CONFIG_UNIFY_PLAN](../plan/ROCK_TOOL_CONFIG_UNIFY_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-22 |
| 最后更新 | 2026-11-22 |
| 分支 | rock（`workspace/rock`）+ seagull（skill 同步） |

## 2. 需求描述

### 2.1 背景

`ToolConnectionConfig`（`.rock/tool-connections.json`）目前只有 `url` + `token`，无法承载「客户端类型 / 根目录 / 配置根目录 / 启动命令」等检测与调试所需的已知信息；LLM 检测发现的这些字段也不会回写。同时，专属助理用 bash 直接写 `tool-connections.json` 时只改文件、不刷新内存缓存，运行中的 Rock 读旧 token，必须重启才生效。

### 2.2 目标

1. `ToolConnectionConfig` 扩展 `clientType`（`gui`/`tui` 单选、可选）、`rootDir`、`configRootDir`（如 `~/.dsh`）、`startupCommand`，统一执行器「配置编辑」。
2. LLM 检测发现的新字段空位回填进连接配置并持久化（不覆盖手填值）。
3. 配置弹窗打开时从缓存回填已知字段，保存时全字段落盘。
4. `connectionsPath` 加文件监听热加载，写文件即时生效、无需重启 Rock。

### 2.3 验收条件

- [ ] `ToolClientType = 'gui' | 'tui'`；`ToolConnectionConfig` 含 `clientType?` / `rootDir?` / `configRootDir?` / `startupCommand?`，均可选填。
- [ ] `setConnectionConfig` / `normalizeConnection` 对新字段「非空保留、空清除」；`dsh` 的 `requiresToken` 校验不变。
- [ ] `detectPrompt` 让专属助理额外输出 `clientType` / `rootDir` / `configRootDir` / `startupCommand`；新增 `parseDetectConnectionPatches` 解析。
- [ ] 检测完成后，`finalizeDetect` 把发现的 clientType/rootDir/configRootDir/startupCommand **仅空位回填**进 `connections` 并 `persistConnections()`，不覆盖手填值。
- [ ] `debugPrompt` 把已配置的 clientType/rootDir/configRootDir/startupCommand 一并传给专属助理。
- [ ] `ConfigModal` 新增客户端类型下拉（gui/tui，可留空）+ 根目录 + 配置根目录 + 启动命令输入；打开回填全字段、保存提交全字段；i18n 补全。
- [ ] `connectionsPath` 加 chokidar 监听（`ignoreInitial` + `awaitWriteFinish`），文件变更即 `loadConnections()` 刷新内存，dispose 时 close watcher。
- [ ] `subagent-dsh-remote` / `subagent-opencode` 无需改动，仍经 `connectionConfig(id)` 读到最新配置。
- [ ] `docs/skill/rock-tool-detect.md` 回报格式补四字段；新字段可被专属助理检测时写入。

## 3. 技术方案摘要

- **配置模型**：`ToolConnectionConfig { url?, token?, clientType?, rootDir?, configRootDir?, startupCommand? }`；`ToolClientType = 'gui' | 'tui'`。
- **归一化**：`setConnectionConfig` 与 `normalizeConnection` 统一「非空才保留」策略，空值清除对应字段。
- **检测回填**：`detectPrompt` 输出 JSON 数组元素扩展新字段；`parseDetectConnectionPatches` 产出 `{ id, clientType?, rootDir?, configRootDir?, startupCommand? }` 补丁；`finalizeDetect` 按「字段为空才回填」合并进 `this.connections` 后 `persistConnections()`。
- **热加载**：参照 `credentials-local` 用 chokidar 监听 `connectionsPath`（`awaitWriteFinish` + `ready` reconcile），变更即 `loadConnections()`；`setConnectionConfig` 自触发重载幂等。
- **UI**：`ConfigModal` 复用 `@deepseek-ai/dsh-client-ui-primitives` + `--dsw-*` token + i18n。

### 影响范围

- **后端（Rock）**：`@rock/rock-tool-inventory`（types / detect / index / client + locales + CSS + 单测）、`package.json`（chokidar）。
- **前端**：`rock-tool-inventory/src/client/*`（配置弹窗）。
- **数据库**：无。
- **API**：Remote 方法签名不变（`setConnectionConfig` 的 config 参数扩展字段，向后兼容）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0115_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- `clientType` 仅 `gui`/`tui` 单选（已确认）；检测回填「空位回填不覆盖手填」（已确认）。
- 连接配置里的 token 在调试时会进入专属助理上下文（模型可见），属本地用户自有凭据；`rootDir`/`startupCommand` 同理按需注入。
- chokidar 热加载沿用 `credentials-local` 的成熟模式，避免手搓 `fs.watch` 的原子替换/半写坑。
