# Development: REQ-0208_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0208_DEVELOPMENT |
| 关联 Requirement | [REQ-0208_ROCK_DEPLOY_EXECUTOR_SKILLS](../requirement/REQ-0208_ROCK_DEPLOY_EXECUTOR_SKILLS.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN](../plan/SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN.md) |
| 所属项目 | Rock（`workspace/rock`，独立 git 仓库） |
| Agent Name | dsh |
| Agent Session | session-677d76ec-b6d1-4bb9-82d2-18bb8c162d84 |
| 开发日期 | 2026-12-08 |
| 状态 | 已完成（实现与单测）；联调待 REQ-0207 端点上线 |

## 2. 实现摘要

Rock 部署 bot 时按云端「部署到执行 Agent」属性安装 skill：

- 部署会话创建前，用 connector key 调用 `GET /v1/bots/:agentBotId/deploy-skills`，一次拿到该 bot 的完整部署清单（含带 frontmatter 的 markdown）。
- 清单以 `deploySkills` 注入部署任务提示，执行器按 `rock-config-<tool>` 的 skill 安装章节逐个安装；清单为空时跳过该章节，部署只处理 provider / config / MCP。
- 拉取失败即部署失败：原因写入 `deployment.error`（`failed to resolve bot deploy skills: ...`），且不创建部署会话，避免静默降级为「照常部署」。
- 部署成功时在 `deployments.json` 记录 `deployedSkills`（slug 列表），失败记录不写。
- Rock 侧不含执行器路径与安装逻辑，这两类知识仍由 `rock-config-dsh` / `rock-config-codex` / `rock-config-opencode` 定义。

## 3. 代码改动点

### Rock（`workspace/rock`，分支 `rock/deploy-executor-skills`，commit `ae62404dc78f1b9c173e54c9be93b74eb9287236`）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-bot-manager/src/types.ts` | 新增 `DeploySkill`（`slug` / `name` / `description?` / `contentHash?` / `markdown`）；`DeploymentRecord` 与 `BotDeploymentRow` 增加可选 `deployedSkills?: string[]`（仅成功部署写入） |
| `packages/rock/rock-bot-manager/src/deploy-skills.ts`（新增） | `resolveDeploySkills(record, botId, warn?)`：GET `{baseUrl}/v1/bots/{encodeURIComponent(botId)}/deploy-skills`，带 `authorization: Bearer {key}`；非 2xx 抛错（含状态码）、`skills` 非数组抛错、网络异常原样上抛；逐项校验 `slug` / `markdown` 为非空字符串，非法项跳过并通过 `warn` 回调记录（插件传入 `ctx.logger.warn`），`name` 缺失回退 `slug`。`deploySkillsPromptSection(skills)`：空数组返回 `''`，非空返回清单 JSON（`slug` / `name` / `description?` / `markdown`）与安装指引 |
| `packages/rock/rock-bot-manager/src/index.ts` | `launchDeploy` 在 `agentPresets.resolve` / `agents.create` 之前拉取清单：无 onboarding record 或 baseUrl/key 为空 → `failed` + `connector key unavailable` 并 return；拉取异常 → `failed` + `failed to resolve bot deploy skills: <原因>` 并 return；成功则日志打印 slug 列表（空列表也打印），并把 `deploySkills` 存到 `deployCurrent`；`deployPrompt` 追加清单段落（为空不加）；`settleDeploy` 成功时持久化 `deployedSkills`；`listDeployableBots` 回传该字段 |
| `packages/rock/rock-bot-manager/tests/deploy-skills.spec.ts`（新增） | mock `fetch`：URL 与 `authorization` 头、200 解析、500 抛错含状态码、`skills` 非数组抛错、空数组、非法项跳过并 warn；prompt 空数组返回 `''`、非空包含每个 slug 与 markdown 片段、包含 description 但不含 contentHash；不发起真实网络、不写临时文件 |
| `packages/rock/rock-bot-manager/README.md` | 新增「部署」章节：deploy-skills 端点契约、清单注入、失败即部署失败、`deployedSkills` 记录、Rock 与执行器文档的职责边界 |

### Seagull

| 文件 | 改动说明 |
|------|----------|
| 无 | 云端点由 REQ-0207 实现；本需求只写本文档，不改 `app/` 与 `app/data/seed` |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `workspace/.rock/deployments.json` | 成功部署记录新增可选字段 `deployedSkills: string[]`（slug 列表）；旧记录无该字段仍可读 |

## 4. 验证结果

- [x] 单元测试通过
- [x] Lint / TypeCheck 通过（改动文件）
- [ ] 功能验证通过（联调）— 依赖的云端端点在当前 Seagull 工作树尚未实现，见下
- 验证说明：

```text
# 定向单测
$ pnpm exec vitest run packages/rock/rock-bot-manager/tests/deploy-skills.spec.ts
 ✓ |thread-safe| packages/rock/rock-bot-manager/tests/deploy-skills.spec.ts (8 tests) 5ms
 Test Files  1 passed (1)
      Tests  8 passed (8)

# 包级回归
$ pnpm exec vitest run packages/rock/rock-bot-manager/tests
 Test Files  12 passed (12)
      Tests  81 passed (81)

# 包类型检查与构建
$ ./node_modules/.bin/tsc -b packages/rock/rock-bot-manager/tsconfig.json
# exit 0
$ ./node_modules/.bin/tsdown --env.DSH_BUILD_FACE host   # 在包目录执行
✔ [@rock/rock-bot-manager] Build complete in 35ms

# 聚合类型检查（含测试/脚本）
$ ./node_modules/.bin/tsx scripts/build.ts --scope check
run-gates: PASS client aggregate check (29.07s)
run-gates: PASS host aggregate check (40.59s)
run-gates: 2 passed, 0 failed, 0 skipped in 40.59s.

# 文档门禁
$ ./node_modules/.bin/tsx scripts/verify-md-links.ts
verify-md-links: 2625 file(s) checked, all relative cross-links and fragments resolve.
```

## 5. 踩坑记录

- **联调端点未上线**：本地 gateway（`http://localhost:3100`，connector key 取自 `workspace/.rock/connector-key.json`）对两个 bot 调 `GET /v1/bots/:id/deploy-skills` 均返回 `HTTP 404 {"message":"Cannot GET /api/v1/bots/:id/deploy-skills"}`；当前 Seagull 工作树 `app/backend` 也搜不到 `deploy-skills` / `listDeploySkillsForBot` 实现。按契约先完成 Rock 实现与单测，联调需等 REQ-0207 端点上线后用同一 curl 复验。
- **pnpm 预执行安装检查**：pnpm 在脚本前做依赖一致性检查，因无 TTY 中止 modules 清理（`ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`），但不影响脚本执行；为减少干扰，后续直接调用 `node_modules/.bin` 下的 `tsc` / `tsdown` / `vitest` / `tsx`。
- **文档门禁既有红**：`verify-doc-budgets` 在未改动的 `AGENTS.md` 上报 2094 > 2080 词（本分支未改该文件）；`verify-export-jsdoc` 在 rock 仓存在大量既有违规（`rock-bot-manager/src/index.ts` 的既有方法等），新增的 `deploy-skills.ts` 导出与 `DeploySkill` 字段未命中违规。
- **包构建顺序**：`tsdown` 只消费 `lib/types` 的 tsc 输出，先执行 `tsc -b packages/rock/rock-bot-manager/tsconfig.json` 再 bundle。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | 无 | — |
