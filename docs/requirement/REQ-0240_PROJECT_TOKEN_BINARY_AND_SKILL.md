# Requirement: REQ-0240_PROJECT_TOKEN_BINARY_AND_SKILL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0240 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_PROJECT_PERMISSION_PLAN](../plan/BOT_PROJECT_PERMISSION_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-a707147b-6dc9-453b-ba53-87ea8833b1d3 |
| 关联 Commit | `cb50d366` docs(plan): PLAN-0301 项目专属 bot 权限（工作目录 token 门禁）；`54a1e627` feat(config): 项目 bot token 二进制与身份 skill token 步骤；`e407abb2` feat(config): 新增 seagull-bot-token-install 技能并优化身份 skill token 步骤 |
| 状态 | done |
| 创建日期 | 2026-12-16 |
| 最后更新 | 2026-12-16 |

## 2. 需求描述

### 2.1 背景

token 的生成必须是一个**不依赖环境的可执行文件**（Go 构建的静态二进制），放在项目仓库、经 GitHub Releases 分发；`bot-{no}` 身份 skill 描述「先下载/校验/运行，把标记放入上下文」的默认第一步，从而把项目 bot 可用性绑定到项目目录。

### 2.2 目标

- 提供跨平台 `seagull-bot-token` 二进制，从 cwd 向上定位 `.seagull/project.json` 并输出合法 token 标记。
- 身份 skill 对项目 bot 渲染 token 生成步骤；全局 bot 不渲染。
- 提供 `seagull-bot-token-install` 安装技能（全员内置 + 部署执行器），工具缺失时按此安装。

### 2.3 验收条件

- [x] `go build` 单二进制无第三方运行时依赖；`seagull-bot-token --bot <no>` 在项目目录内输出 `[SEAGULL-BOT-AUTH v1 ...]`。
- [x] 目录内无 `.seagull/project.json` 时以非 0 退出并给出清晰提示；任何输出不含 key。
- [x] GitHub Actions 在 tag 上产出 linux/darwin/windows × amd64/arm64 资产 + `.sha256`（workflow 已就绪，待打 tag 实际产出）。
- [x] 身份 skill 渲染：项目 bot 含 token 步骤（含 release tag 与命令），全局 bot 无该步骤。
- [x] 身份 skill 先检查工具是否存在（`seagull-bot-token --version`）；存在直接调用，不存在按 `seagull-bot-token-install` 技能安装。
- [x] 新增 seed 技能 `seagull-bot-token-install`（`builtinForAllBots: true` + `deployToExecutor: true`）。

## 3. 技术方案摘要

详见 plan §5.3 与 §5.1 的标记/签名常量。要点：

- 二进制仅用 Go 标准库：`crypto/hmac`、`crypto/sha256`、`encoding/json`、`os`、`path/filepath`、`time`。
- 定位逻辑：从 `os.Getwd()` 逐级向上 `filepath.Join(dir, ".seagull", "project.json")`，找到即读；到文件系统根仍未找到则失败。
- 签名：`HMAC-SHA256(botAuthKey, "<projectId>|<botNo>|<epochMs>")` hex；stdout 只打印一行标记。
- 身份 skill：在 `seagull-bot-identity.md` 增加 `{projectAuthSection}` 占位；`bot-identity.util.ts` 仅在 `projectId` 非空时渲染，流程为「先检查工具是否存在 → 不存在按 `seagull-bot-token-install` 安装 → 运行 `--bot {no}` → 原样放入会话 → 失败即停」。

### 影响范围

- **执行器配置 / 工具**：`tools/seagull-bot-token/`（Go 源码）、`.github/workflows/release-bot-token.yml`。
- **技能**：`app/data/seed/skills/seagull-bot-identity.md`、`app/data/seed/skills/seagull-bot-token-install.md`、`app/backend/apps/agents/src/modules/skills/bot-identity.util.ts`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0240_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- release tag 与 token 协议版本（v1）绑定；skill 固定 tag，避免拉取到不兼容版本。
- 下载需校验 `.sha256`；网络不可用时，允许本地已缓存版本（缓存路径约定写入 skill 文案）。
