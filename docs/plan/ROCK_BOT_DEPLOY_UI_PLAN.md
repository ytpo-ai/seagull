# Plan: ROCK_BOT_DEPLOY_UI_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / bot 部署） |
| 需求管理 ID | REQ-0113 / REQ-0114 |
| 所属项目 | Rock（`workspace/rock`）+ Seagull（skill 同步） |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-22 |

## 2. 背景

bot 部署到 codex / dsh / opencode 一直靠手工改各自配置文件 + 重启，门槛高。需要把它做成 UI 触发：bot 管理页「部署 bot」按钮（弹框列未部署 + 一键部署）+ 单 bot 卡片「部署」按钮；点击后由专属助理按 skill 执行「写配置 + 重启（+ dsh 收 token）」。

已确认决策：
1. **「未部署」判定 = Rock 记录的部署状态**（不探测外部配置文件）。
2. **部署执行主体 = 助理全包**（写配置 + 重启 + 收集 dsh token）。
3. codex 落点：`~/.codex/config.toml` + `codex app-server daemon restart`。

## 3. 目标

1. Rock 记录每个 bot 的部署状态（已部署 / 未部署 / 部署中 / 失败），按 agent 工具区分。
2. 后端 `listDeployableBots` / `deployBot(id)` / `deployAll()`：把 bot 的部署清单 + 目标工具 + skill slug 交给专属助理执行。
3. 前端 bot 管理页「部署 bot」按钮 + 弹框（未部署列表 + 一键部署），单 bot 卡片「部署」按钮。
4. 三个 config skill（dsh/opencode/codex）动态取配置（不写死），dsh 部署后收新 token 回写 Rock。
5. 部署完成后状态回写、UI 可见。

## 4. 执行步骤

1. [ ] **部署状态存储**：`rock-bot-manager` store 增加 `deployments: Record<agentBotId, { toolType, status: 'deployed'|'deploying'|'failed', deployedAt, error? }>`，持久化到 `bots.json`（或独立 JSON）。
2. [ ] **后端触发**：`resolveDebugBot` 复用产出 checklist；`deployBot(id)` 拼 prompt（checklist + toolType + skill slug）启动专属助理 session；`deployAll()` 串行遍历未部署；`@Remote` 暴露 `listDeployableBots` / `listDeployments` / `deployBot` / `deployAll` / `deploymentState`。
3. [ ] **部署状态回写**：助理完成后（session 结束）按结果把 deployment 置 deployed/failed；dsh 分支额外从 `/tmp/dsh-web.log` 抓 token，`setConnectionConfig('dsh', {url, token})`。
4. [ ] **前端 UI**：管理页顶部「部署 bot」按钮 → 弹框（未部署列表 + 「一键部署」）；bot 卡片「部署」按钮；部署中/完成/失败态；i18n + `--dsw-*` token。
5. [ ] **skill**：dsh/opencode 动态取清单（已改）；新增 `rock-config-codex`；三 skill sync 到 `agent_skills` + 绑定专属助理。
6. [ ] **联调**：单 bot 部署 → 配置写入 → 重启 → dsh token 回收 → 健康检查；一键部署串行验证。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0113 | bot 部署能力：部署状态 + 后端触发 + 助理执行 + skill（dsh/opencode/codex）+ dsh token 回收 | [REQ-0113_ROCK_BOT_DEPLOY](../requirement/REQ-0113_ROCK_BOT_DEPLOY.md) | draft |
| REQ-0114 | bot 部署 UI：管理页「部署 bot」弹框 + 一键部署 + 单卡「部署」按钮 | [REQ-0114_ROCK_BOT_DEPLOY_UI](../requirement/REQ-0114_ROCK_BOT_DEPLOY_UI.md) | draft |

## 6. 关键影响点

- **Rock 仓库**：`rock-bot-manager`（`store.ts` / `index.ts` / `types.ts` / `client/*`）+ `rock-tool-inventory`（token 落点，复用 `setConnectionConfig`）。
- **Seagull 仓库**：`docs/skill/rock-config-{dsh,opencode,codex}.md`（文案）+ sync 到 `agent_skills`。
- **数据库**：无新集合（部署状态落 Rock 本地 JSON）。

## 7. 风险与依赖

- **技能前置**：skill 必须先 sync 到 `agent_skills` 且绑定专属助理，否则助理 `skill_get` 403；这是部署能跑通的前提。
- **助理执行可靠性**：LLM 多步写文件+重启不如后端直写稳；缓解：清单由后端算、命令由 skill 固化、后端做结果校验与状态兜底。
- **dsh token 回收**：`tool-connections.json` 只改文件不更新内存，优先调 `setConnectionConfig`。
- **codex 多 bot 冲突**：`config.toml` 的 `model_provider` 是全局的，一个 codex home 只能指向一个 bot；多 bot 需 per-bot `CODEX_HOME`（后续）。
- **并发**：一键部署必须串行（同一文件/端口）。

## 8. 备注

- 部署清单（checklist）来源：`rock-bot-manager.getLlmProxy(botId)`（`proxy.ts` 的 `buildLlmProxyChecklist`）。
- 统一命名：provider name = `Rock/{botName}`，model name = `{modelId}/{botName}`。
- UI 规范：`workspace/rock/docs/rules/UI.md`。
