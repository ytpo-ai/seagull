# Development: REQ-0248_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0248_DEVELOPMENT |
| 关联 Requirement | [REQ-0248](../requirement/REQ-0248_TOKEN_BINARY_PROVISION.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Rock + Seagull |
| Agent Name | dsh |
| Agent Session | session-1630f415-92eb-4b95-89f5-b41d21c9a8be |
| 开发日期 | 2026-12-18 |
| 状态 | 已完成 |

## 2. 实现摘要

REQ-0248 把 `seagull-bot-token` 从根仓迁到 rock 仓（源码 + 预编译 bin），由 Rock workspace 建立（onboarding）时按本地 OS/arch 复制到执行器可见缓存路径，取代 agent 懒装 / GitHub Releases 下载：

- rock 仓新增 `packages/rock/exec_tools/seagull-bot-token/`（Go 源码 + `bin/` 预编译，覆盖 `linux`/`darwin`/`windows` × `amd64`/`arm64`），随仓提交。
- `rock-workspace` 在 `initialize()`（首次 onboarding）与加载已初始化 workspace 时，按 `process.platform`/`process.arch` 选择对应资产，复制到 `~/.cache/seagull/bin/seagull-bot-token`（Windows `%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`）并 `chmod 0755`；覆盖旧文件，缓存被清可自愈，幂等。
- 根仓删除 `tools/seagull-bot-token/` 与 `.github/workflows/release-bot-token.yml`；`bot-identity.util.ts` 去掉 `BOT_TOKEN_RELEASE_TAG` pin；`seagull-bot-token-install` 技能从「下载 GitHub Release」改为「从 Rock 随仓 bin 恢复」（不联网下载），身份 skill 第 2 步「激活 seagull-bot-token-install」保留兜底。

## 3. 代码改动点

### Rock

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/exec_tools/seagull-bot-token/`（新增） | 迁入 Go 源码（`main.go`/`main_test.go`/`go.mod`/`README.md`）+ `bin/` 六平台预编译（`seagull-bot-token-{linux,darwin,windows}-{amd64,arm64}`，Windows 带 `.exe`） |
| `packages/rock/rock-workspace/src/service.ts` | 新增 `provisionExecTools()`（`initialize()` 与加载已初始化状态时调用）；新增 `DEFAULT_EXEC_TOOLS_DIR`、`defaultExecToolsBinDir()`、`botTokenAssetName()`、`botTokenFileName()`；`WorkspaceServiceOptions` 增 `execToolsDir`/`execToolsBinDir` |
| `packages/rock/rock-workspace/src/index.ts` | `Config` 增 `execToolsDir`（默认 `packages/rock/exec_tools`），透传给 `WorkspaceService` |
| `packages/rock/rock-workspace/tests/workspace.spec.ts` | 新增资产映射、安装路径、复制（含 chmod）、缺资产跳过 4 组用例；既有用例隔离 `execToolsDir`/`execToolsBinDir` 到临时目录 |
| `packages/rock/rock-workspace/README.md` | 补充 provisioning 说明、`execToolsDir` 配置项、npm 分发需覆盖 `execToolsDir` 的 Known Limitation |

### Seagull

| 文件 | 改动说明 |
|------|----------|
| `tools/seagull-bot-token/`（删除） | 迁出后的 Go 源码删除 |
| `.github/workflows/release-bot-token.yml`（删除） | 退役 GitHub Releases 构建/发布路径 |
| `app/backend/apps/agents/src/modules/skills/bot-identity.util.ts` | 去掉 `BOT_TOKEN_RELEASE_TAG` pin；身份 skill 第 2 步文案改为「从 Rock 随仓预编译 bin 重新复制到 `~/.cache/seagull/bin/`」，保留 `seagull-bot-token-install` 兜底 |
| `app/backend/apps/agents/src/modules/skills/bot-identity.util.spec.ts` | 移除 `bot-token-v1.0.0`/`.sha256`/`chmod +x` 断言，新增 `~/.cache/seagull/bin` 断言 |
| `app/data/seed/skills/seagull-bot-token-install.md` | 从「下载 GitHub Release + 校验 .sha256」改为「从 Rock 随仓 bin 重新复制（不联网下载）」，version 0.1.0 → 0.2.0 |

## 4. 验证结果

- [x] `go test ./...`（exec_tools/seagull-bot-token）通过
- [x] 六平台交叉编译成功，本机 `seagull-bot-token-darwin-arm64 --version` 输出 `seagull-bot-token 1.0.0`、`--bot` 输出合法 marker
- [x] rock-workspace vitest 20 passed（含新增 provisioning 用例）
- [x] rock `pnpm run typecheck` 5 gates passed
- [x] seagull bot-identity.util.spec 9 passed

## 5. 踩坑记录

- rock 仓 tsdown 将 `src/index.ts`+`src/service.ts` 打包为单一 `lib/index.js`，`import.meta.url` 在源码（tsx）与产物（lib）下均解析到包目录，`new URL('../../exec_tools/', import.meta.url)` 一致指向 `packages/rock/exec_tools/`。
- 既有 workspace 测试直接构造 `WorkspaceService` 会触发默认 `execToolsBinDir`（真实 `~/.cache/seagull/bin`）写入并打印 EPERM 警告；需在测试中注入临时 `execToolsDir`/`execToolsBinDir` 隔离。
- Go 构建在文件沙箱下默认写 `~/Library/Caches/go-build` 被拒，需 `GOCACHE`/`GOPATH` 指向可写目录。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 7. 关联 Commit

| 仓库 | Commit |
|------|--------|
| Rock | `2e3d828f23` feat(rock-workspace): REQ-0248 自持 seagull-bot-token 源码+bin，workspace 建立时按 OS 复制到缓存 |
| Seagull | `4255005c` feat(bot-token): REQ-0248 迁移 seagull-bot-token 到 rock 仓，退役 GitHub Release 下载 |
