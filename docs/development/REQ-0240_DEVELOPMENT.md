# Development: REQ-0240_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0240_DEVELOPMENT |
| 关联 Requirement | [REQ-0240](../requirement/REQ-0240_PROJECT_TOKEN_BINARY_AND_SKILL.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_PROJECT_PERMISSION_PLAN](../plan/BOT_PROJECT_PERMISSION_PLAN.md)（PLAN-0301） |
| 所属项目 | Seagull |
| Agent Name | lead |
| Agent Session | session-60f968eb-b9be-4ceb-bb0a-9b342823dd77 |
| 开发日期 | 2026-12-16 |
| 状态 | 已完成 |

## 2. Commit 记录

| Commit | 说明 |
|--------|------|
| `54a1e627` | feat(config): 项目 bot token 二进制与身份 skill token 步骤 |
| `e407abb2` | feat(config): 新增 seagull-bot-token-install 技能并优化身份 skill token 步骤 |

## 3. 实现摘要

- 新增 Go 单二进制 `tools/seagull-bot-token`（仅标准库）：从 cwd 逐级向上查找 `.seagull/project.json`，校验 `schemaVersion`/`projectId`/`botAuthKey`，按 `HMAC-SHA256(botAuthKey, "<projectId>|<botNo>|<epochMs>")` 签名并输出单行 `[SEAGULL-BOT-AUTH v1 project=<projectId> bot=<no> ts=<epochMs> sig=<hex>]`；错目录/文件无效应以非 0 退出且 stderr 清晰提示，任何 stdout/stderr 都不输出 key；支持 `--version`。
- 新增 `.github/workflows/release-bot-token.yml`：`bot-token-v*` tag 触发，构建 linux/darwin/windows × amd64/arm64 资产（Windows 为 `.exe`）并生成同名 `.sha256`，校验后发布 GitHub Releases。
- 身份 skill 模板 `seagull-bot-identity.md` 增加 `{projectAuthSection}` 占位；`bot-identity.util.ts` 仅在 `projectId` 非空时渲染「默认第一步：生成项目 token」（含固定 release `bot-token-v1.0.0`、下载/校验/`chmod +x`、缓存路径、`--bot {no}`、原样放入会话消息、失败即停），全局 bot 渲染为空；seed manifest 版本 15 → 16 触发既有实例重灌该 skill。
- 新增 seed 技能 `seagull-bot-token-install`（`builtinForAllBots: true` + `deployToExecutor: true`）：先检查、后安装固定 release、校验 `.sha256`、`chmod +x`/加入 PATH、缓存复用；身份 skill 的 `{projectAuthSection}` 改为「先检查工具是否存在 → 不存在按安装技能安装 → 运行 → 原样放入会话 → 失败即停」，seed manifest 版本 16 → 17。

## 4. 代码改动点

### 工具 / CI

| 文件 | 改动说明 |
|------|----------|
| `tools/seagull-bot-token/go.mod`（新增） | 仅标准库，无第三方依赖 |
| `tools/seagull-bot-token/main.go`（新增） | 向上定位项目文件、校验、HMAC 签名、输出标记；错误不泄露 key |
| `tools/seagull-bot-token/main_test.go`（新增） | 标记格式/签名、嵌套目录向上查找、错目录非 0、无效文件不泄露 key、参数校验、`--version` 共 9 个用例 |
| `tools/seagull-bot-token/README.md`（新增） | 用法、协议/签名、构建、Release 资产与校验、安全说明 |
| `.github/workflows/release-bot-token.yml`（新增） | tag 触发、多平台构建、`.sha256` 生成与校验、GitHub Releases 发布 |

### 后端 / Skill

| 文件 | 改动说明 |
|------|----------|
| `app/data/seed/skills/seagull-bot-identity.md` | 新增 `{projectAuthSection}` 占位 |
| `app/data/seed/skills/seagull-bot-token-install.md`（新增） | 安装 `seagull-bot-token` 的通用技能（builtinForAllBots + deployToExecutor） |
| `app/backend/apps/agents/src/modules/skills/bot-identity.util.ts` | 渲染 `{projectAuthSection}`（仅项目 bot）；流程改为先检查存在 → 按安装技能安装 → 运行 → 原样放入会话 → 失败即停 |
| `app/backend/apps/agents/src/modules/skills/bot-identity.util.spec.ts` | 新增项目 bot 含 token 步骤、全局 bot 不含 token 步骤 2 个用例；断言先检查/安装技能引用 |
| `app/data/seed/manifest.json` | 版本 15 → 16 → 17，登记 changelog |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 无 |

## 5. 验证结果

- [x] Go 单元测试通过：`go test ./...`（9 用例）；`go vet ./...`、`gofmt -l .` 无输出；`CGO_ENABLED=0 go build` 成功并可执行
- [x] 后端单元测试通过：`bot-identity.util.spec.ts`（9 用例，含项目/全局 bot 渲染差异）
- [x] 后端单元测试通过：`skill-doc-loader.service.spec.ts` + `skill.service.spec.ts`（19 用例）
- [x] Lint 通过（改动文件 eslint 0 error）；Go vet 通过
- [x] Workflow YAML、seed manifest JSON 语法校验通过
- 验证说明：
  - CLI 在项目目录及任意子目录输出合法标记；无 `.seagull/project.json` 或文件失效时非 0 退出并在 stderr 给出提示；输出不包含 key。
  - 全量 `tsc --noEmit` 仅报已有的 `mcp-client.controller.ts` TS4053（未改文件、与本次无关）。
  - GitHub Releases 资产需推送 `bot-token-v*` tag 后由 Actions 实际产出（本地无法触发）；workflow 已做静态语法校验。

## 6. 踩坑记录

- 本机 Go 默认 build cache 位于 `~/Library/Caches/go-build`，在 workspace-write 沙箱下不可写；测试时以 `GOCACHE=/tmp/...` 规避。
- 身份 skill 的 `{projectAuthSection}` 由 `renderPlaceholders` 在最后统一替换，section 内部直接用已解析的 `no`，避免占位符二次替换。

## 7. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
