# Development: REQ-0249_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0249_DEVELOPMENT |
| 关联 Requirement | [REQ-0249](../requirement/REQ-0249_BOT_TOKEN_INSTALL_DEPLOY_ABSOLUTE_PATH.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Rock + Seagull |
| Agent Name | dsh |
| Agent Session | session-7276f87c-692f-4528-a681-b9d1cd69ed99 |
| 开发日期 | 2026-12-19 |
| 状态 | 已完成 |

## 2. 实现摘要

REQ-0249 修正 REQ-0248 的两处：① 把 `seagull-bot-token` 的安装从 `rock-workspace`（onboarding 纯代码逻辑，无法测试可执行）移到 bot 部署过程（部署技能 check-then-install）；② 身份 skill 改用绝对路径调用（DSH bot 会话 shell 是 `bash -c` 非交互、非 login，不 source rc 文件、也未注入 PATH，故零 PATH 注入）。

- 根仓 `bot-identity.util.ts`：身份 skill 第 1 步「检查」与第 4 步「生成」改用绝对路径 `~/.cache/seagull/bin/seagull-bot-token`（Windows `%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`），去掉 `command -v` / 裸名依赖。
- 根仓部署技能 `rock-config-{dsh,codex,opencode}.md` 加 §2c「预装 seagull-bot-token 二进制」：`test -x` 检查、缺失则按本地 OS/arch 从 rock `packages/rock/exec_tools/seagull-bot-token/bin/` 复制到缓存路径并复验。
- 根仓 `seagull-bot-token-install` 描述从「workspace 建立时预装」改为「bot 部署时预装」（兜底恢复逻辑不变）。
- rock 仓 `rock-workspace` 移除 `provisionExecTools()` 及相关 helpers（`defaultExecToolsBinDir` / `botTokenAssetName` / `botTokenFileName`）与 `execToolsDir` config，回归纯 workspace 初始化职责。

## 3. 代码改动点

### Seagull（根仓）

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/skills/bot-identity.util.ts` | 身份 skill 文案用绝对路径调用 token 二进制 |
| `app/backend/apps/agents/src/modules/skills/bot-identity.util.spec.ts` | 断言同步为绝对路径 |
| `app/data/seed/skills/rock-config-{dsh,codex,opencode}.md` | 加 §2c check-then-install |
| `app/data/seed/skills/seagull-bot-token-install.md` | 描述改为「bot 部署时预装」 |

### Rock

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-workspace/src/service.ts` | 移除 provisionExecTools + helpers + 相关 imports |
| `packages/rock/rock-workspace/src/index.ts` | 移除 execToolsDir config |
| `packages/rock/rock-workspace/tests/workspace.spec.ts` | 移除预装相关测试与 execTools 选项 |
| `packages/rock/rock-workspace/README.md` | 移除预装描述 + execToolsDir 说明 |

## 4. 测试与验收

- [x] 根仓：`pnpm jest apps/agents/src/modules/skills/bot-identity.util.spec.ts`（9 passed）。
- [x] rock 仓：`pnpm vitest run packages/rock/rock-workspace/tests/workspace.spec.ts`（16 passed）。
- [x] rock 仓：`pnpm exec tsc --noEmit -p packages/rock/rock-workspace/tsconfig.json`（exit 0）。
- [x] rock 仓 pre-commit（lint / whitespace / vendor manifest guard）全通过。

## 5. 备注

- 未触碰 `test` 上他人未提交的 reasoning 相关改动（`bootstrap-steps.ts` / `team-seed-loader.ts` / `rock-config-dsh.md` 的 `none→off` 修正），`rock-config-dsh.md` 仅提交了 §2c（check-then-install）一档，reasoning 改动保持未提交。
