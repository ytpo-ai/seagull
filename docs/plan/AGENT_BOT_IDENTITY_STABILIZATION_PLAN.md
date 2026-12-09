# Plan: AGENT_BOT_IDENTITY_STABILIZATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0289 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md)（身份/工号）+ [CONNECTOR](../feature/CONNECTOR.md)（Rock 部署模型名） |
| 所属项目 | Seagull + Rock（Rock 为 `workspace/rock` 独立仓库） |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 优先级 | high |
| 创建日期 | 2026-12-08 |

## 2. 背景

执行器（dsh/codex/opencode）在跑 seagull 派发的任务时，存在两个身份相关问题：

1. **「我是谁」反复研究（问题 1）**：执行器 agent 手里只有一个不透明 `agentBotId`，没有稳定、可直读的身份。链路三层叠加导致反复研究：
   - rock `seagull-identity.renderAgents()` 渲染的 agent 条目只有 `{ id, provider, model, sessionId }`（`service.ts:122-142`），**无 name / role / project / 工号**。
   - 云端 LLM Proxy 直通路径（`llm-proxy.service.ts:297 buildPassthroughPipeline`）**不注入身份块**（`renderIdentityBlock` 在旧 `injectContext` 不可达路径里）。
   - `seagull-bot-rd-worker.md` §2.1 教 agent「用 `builtin.agent.bot.list` + agentId 定位自己」，但 prompt 里没有可用的 agentId/工号，只能 list 全量再猜 → 反复研究。
2. **模型名绑定可变 name（问题 2）**：rock `proxy.ts:66` 把模型名拼成 `${modelId}/${name}`，`name` 是 bot 的可变显示名（如「全栈开发」）；一旦 seagull 里改名，执行器 cordis 里的 provider/模型名就漂移，与执行器配置不一致。

## 3. 目标

1. **bot 工号**：给每个 bot 分配稳定工号（`1 个大写字母 + 4 位数字`，如 `B0004`），创建/seed 按系统递增、唯一索引；执行器配置里的**稳定键全部用工号**——provider key `rock-{no}`、baseURL `/v1/bots/{no}`、模型名 `{modelId}/{no}`——彻底与可变 `name` 解耦。
2. **`builtin.agent.bot.show` 工具**：执行器通过 seagull MCP 调用该工具，**无参**直接返回「我是谁」（工号/name/role/project/skills/tools），零猜、省 token、server 权威。
3. **每 bot 动态 `Bot-{no}` skill**：云端在部署时按 bot 数据（no/name/role/tools/skills/project）把一份**带占位符的模板**实例化为 `Bot-{no}`（如 `Bot-B0004`），由 Rock 写入执行器 skill 目录；dsh 里 `/bot-b0004` 激活即用该 bot 身份。内容 =「我是谁 + 有哪些工具/技能 + 场景路由（plan/fix/enhance → 激活 `seagull-bot-rd-worker`）+ 如何自我更新」。与 `seagull-bot-rd-worker` **并存**。
4. **清理重部署**：清理 dsh/opencode/codex 旧 provider/agents 配置，按新工号重新部署。

## 4. 执行步骤

1. [ ] **bot 工号字段 + 分配**（Seagull）：`agent.schema.ts` 加 `no` 字段（格式 `^[A-Z]\d{4}$`，唯一稀疏索引）；`createAgent` 分配下一个工号；seed 团队 bot 分配工号；`seat-claim` 认领信息带上 `no`。
2. [ ] **`builtin.agent.bot.show` 工具**（Seagull）：新增 `TOOL_ID__AGENT_SHOW`，handler 用 MCP 鉴权上下文里的 `agentId` 加载自身并返回身份；工具加入 AUTH_FREE（全员可调）。
3. [ ] **每 bot `Bot-{no}` skill 模板 + 渲染**（Seagull）：新增模板 `app/data/seed/skills/seagull-bot-identity.md`（`deployToExecutor: true` + `perBotIdentity: true`，占位符 `{no}`/`{name}`/`{roleCode}`/`{projectId}`/`{tools}`/`{skills}`）；`listDeploySkillsForBot` 按 bot 数据渲染成 `bot-{no}` skill（目录/name 小写）；`manifest.json` 版本 +1。
4. [ ] **模型名用工号**（Rock）：`SeatClaim` 加 `no`；`buildLlmProxyChecklist` 的 `modelName` 从 `{modelId}/{name}` 改为 `{modelId}/{no}`；`getLlmProxy` 传 `no`。
5. [ ] **清理重部署**（Rock/ops）：清理 dsh/opencode/codex 旧 provider/agents 配置，重新部署绑定的 bot，校验模型名已是工号。
6. [ ] **测试与文档**：后端 jest（工号分配/唯一/bot.show/claims no）、Rock 单测（checklist modelName 用工号）；更新 `docs/feature/AGENT_BOT.md`、`docs/feature/CONNECTOR.md`、`docs/api/AGENTS_API.md`、本 plan/requirement 状态与 dailylog。

## 5. 文件级实施指导

### 5.1 关键契约（决策已定）

| 决策项 | 取值 |
|---|---|
| 工号格式 | `1 个大写字母 + 4 位数字`，正则 `^[A-Z]\d{4}$`，示例 `B0004` |
| 工号字段名 | `no`（`agent_bots` 集合新增字段，唯一稀疏索引） |
| 工号语义 | **稳定配置键/模型名**；`name` 仍是「给人看的显示名」，二者解耦 |
| provider key | `rock-{no}`（保留工号原样，如 `rock-B0004`；替换原 `rock-{agentBotId}`） |
| baseURL | `http://127.0.0.1:4090/v1/bots/{no}`（relay 解析 no → agentBotId 后转发云端） |
| 模型名 | `{modelId}/{no}`（rock `buildLlmProxyChecklist.modelName`） |
| provider 显示名 | `Rock/{no}`（稳定；人类可读名走 bot.show 返回的 `name`） |
| `bot.show` 返回 | `{ no, name, roleCode, position, projectId, projectRole, skills, tools, defaultActiveSkillIds }` |
| 每 bot 身份 skill | 动态渲染：seed 模板 + bot 数据 → slug/目录 `bot-{no}`（如 `bot-b0004`），部署到执行器，`/bot-{no}` 激活；标题/描述同样用小写 `bot-{no}` |
| 与 rd-worker 关系 | **并存**：`Bot-{no}` 只做「身份 + 场景路由」，工作流由 `seagull-bot-rd-worker` 承担 |
| 自更新 | `/bot-{no} 检查更新` → `bot.show` 拉最新 + 拉云端模板 → 重渲染 → 写回 `bot-{no}` skill 文件 |

### 5.2 REQ-0210（Seagull 端）

| 文件（新增/修改） | 改动要点 | 关键数据结构 / 接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/apps/agents/src/schemas/agent.schema.ts` | 新增 `no` 字段 + 唯一稀疏索引 | `@Prop({ type: String, trim: true }) no?: string;`<br>`AgentSchema.index({ no: 1 }, { unique: true, sparse: true })` | schema 编译通过；重复 no 入库被拒 |
| `app/backend/apps/agents/src/modules/agents/agent.service.ts` | `createAgent` 在落库前分配下一个工号（读当前最大 `no` 递增）；`updateAgent` 不允许改 `no` | `private async allocateBotNo(): Promise<string>`（`^[A-Z]\d{4}$`，默认从 `B0001` 起，超 `B9999` 进位下一字母） | 新建 bot 自动带 `B0004` 式工号；重跑幂等；改名不改变工号 |
| `app/backend/scripts/bootstrap/team-seed-loader.ts` | seed bot 分配工号（复用 `allocateBotNo` 或从 `bot.json` 显式声明 `no`） | seed bot 落库后带 `no` | 重跑 bootstrap 幂等；seed bot 工号稳定 |
| `app/backend/apps/agents/src/modules/connectors/seat-claim/seat-claim.service.ts` | `SeatClaimInfo` / `AssistantInfo` 增 `no?`；`enrichList` 从 agent 读 `no` 回填 | `SeatClaimInfo.no?: string` | claims 端点返回 `no`，rock 能拿到 |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-definitions.ts` | 新增 `TOOL_ID__AGENT_SHOW = 'builtin.agent.bot.show'` | — | 常量可导出 |
| `app/backend/apps/agents/src/modules/tools/builtin/agent-tool-handler.service.ts` | 新增 `showAgentByMcp(agentId)`：按 `agentId` 查 agent + role，返回身份（工号/name/roleCode/position/projectId/projectRole/skills/tools/defaultActiveSkillIds） | 复用 MCP 鉴权上下文里的 `agentId`（`agent-api-key` 模式），**无参** | bot.show 无参返回自身身份；project key 模式需显式传 `agentId` |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts` | 注册 `builtin.agent.bot.show` 工具（schema：无必填参数）+ 加入 `AUTH_FREE_TOOL_IDS` | inputSchema 无必填字段 | tools/list 出现该工具；任意 bot 可调 |
| `app/backend/apps/agents/src/schemas/agent-skill.schema.ts` | 新增 `perBotIdentity` 布尔字段（标记「每 bot 身份模板」） | `@Prop({ default: false }) perBotIdentity?: boolean;` | schema 编译通过 |
| `app/data/seed/skills/seagull-bot-identity.md`（新增，模板） | 每 bot 身份模板：占位符 `{no}`/`{name}`/`{roleCode}`/`{projectId}`/`{tools}`/`{skills}`；正文 = ①「你是 {name}（工号 {no}，角色 {roleCode}，项目 {projectId}）」②「可用工具 {tools}、技能 {skills}」③「场景路由：plan/fix/enhance → 激活 seagull-bot-rd-worker」④「自我更新：`/Bot-{no} 检查更新` → 调 bot.show + 拉模板 → 重渲染写回」；frontmatter `deployToExecutor: true` + `perBotIdentity: true`（**不** builtinForAllBots） | — | 检测同步后 DB 中该 skill `perBotIdentity=true`；`/v1/bots/:id/deploy-skills` 返回渲染后的 `Bot-{no}` |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` | `listDeploySkillsForBot`：对 `perBotIdentity: true` 的 skill，用该 bot 的 no/name/role/tools/skills/projectId 替换占位符，渲染成 `bot-{no}` skill，`slug` 动态设为 `bot-{no}`（frontmatter `name: bot-{no}`） | `DeploySkill.slug` 对模板项 = `bot-{no}`；`renderBotIdentitySkill(bot, template)` | 部署清单含 `bot-b0004`（正文已填 B0004 的身份/工具/技能） |
| `app/data/seed/manifest.json` | `version: 8 → 9`（触发 migration 回填工号 + 导入身份模板） | — | 启动后 `system_bootstrap.seedManifestVersion = 9` |

### 5.3 REQ-0211（Rock 端，`workspace/rock` 独立仓库）

| 文件（新增/修改） | 改动要点 | 关键数据结构 / 接口契约 | 验收点 |
|---|---|---|---|
| `packages/rock/seagull-identity/src/types.ts` | `SeatClaim` / `AssistantRef` 增 `no?: string` | `no?: string` | 类型导出可用；claims 带 no |
| `packages/rock/rock-bot-manager/src/types.ts` | `LlmProxyChecklist` 保留 `agentBotId`（云端端点用）+ 增 `no` | `LlmProxyChecklist { agentBotId; no; providerId; displayName; baseUrl; modelId; modelName; ... }` | 类型导出可用 |
| `packages/rock/rock-bot-manager/src/proxy.ts` | `buildLlmProxyChecklist`：`providerId` 用 `no`（`rock-{no}`，保留大写）、`baseUrl` 用 `/v1/bots/{no}`、`modelName` 用 `${modelId}/${no}`、`displayName` 用 `Rock/{no}`；`agentBotId` 字段保留 | `buildLlmProxyChecklist(agentBotId, no, modelId, facts, wireProtocol, supportedProtocols?)` | provider key = `rock-B0004`、baseURL 含 no、模型名 = `{modelId}/{no}` |
| `packages/rock/rock-bot-manager/src/index.ts` | `getLlmProxy`：`ref.no ?? ref.name` 传给 `no` 参数（无工号回退 name 保兼容）；`providerId`/`baseUrl` 随之用工号 | — | 部署清单 key/baseURL/modelName 全部用工号 |
| `packages/rock/rock-llm-relay/src/relay.ts` | 路由解析后把 URL 段（可能为工号 `no` 或 `agentBotId`）解析成云端 `agentBotId`：新增 options 回调 `resolveAgentBotId(routeKey)`，`forward` 用解析后的 agentBotId 转发 | `parseRelayRoute` 不变；`RockLlmRelayOptions.resolveAgentBotId(routeKey: string): string \| undefined` | `/v1/bots/B0004` 与 `/v1/bots/{agentBotId}` 都能路由，云端仍按 agentBotId |
| `packages/rock/rock-llm-relay/src/index.ts` | 提供 `resolveAgentBotId`：按 `identity.getClaims()/getAssistants()` 的 `no` 命中则返回 `agentBotId`，否则原样返回（兼容旧 agentBotId） | — | no 命中解析、未命中回退 |
| `packages/rock/rock-llm-relay/src/types.ts` | `RockLlmRelayOptions` 增 `resolveAgentBotId`；`RelayRoute.agentBotId` 语义变为「已解析的云端 id」 | — | 类型编译通过 |
| `packages/rock/rock-bot-manager/tests/*` + `packages/rock/rock-llm-relay/tests/*` | 单测：checklist 用工号、getLlmProxy 透传、relay 解析工号→agentBotId、未命中回退 | vitest | 单测通过 |
| —（ops） | 清理 dsh/opencode/codex 旧 provider/agents 配置，重新部署；校验 cordis 里 provider key/baseURL/模型名均已用工号 | — | 部署后执行器稳定键全部用工号，bot 改名不再漂移 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0210 | Seagull 端：bot 工号字段+分配 + `builtin.agent.bot.show` 工具 + 每 bot `Bot-{no}` skill 模板/渲染 + claims 返回 no | [REQ-0210_BOT_NO_AND_IDENTITY_SHOW.md](../requirement/REQ-0210_BOT_NO_AND_IDENTITY_SHOW.md) | done |
| REQ-0211 | Rock 端：部署清单稳定键用工号（provider key/baseURL/模型名）+ relay 解析工号→agentBotId + 清理重部署 | [REQ-0211_ROCK_BOT_NO_MODEL_NAME.md](../requirement/REQ-0211_ROCK_BOT_NO_MODEL_NAME.md) | done |

## 7. 关键影响点

- **后端**：Agent schema/服务、skill schema（`perBotIdentity`）、seat-claim 认领信息、MCP 工具（definitions/handler/catalog/AUTH_FREE）、`listDeploySkillsForBot` 渲染 `Bot-{no}`。
- **前端**：可选——bot 详情/列表展示工号（本轮不做，仅后端落库与透出）。
- **数据库**：`agent_bots` 新增 `no` 字段 + 唯一稀疏索引；manifest 版本 9 触发 migration 回填存量 bot 工号。
- **API**：claims 端点响应增 `no`；MCP tools/list 增 `builtin.agent.bot.show`；`/v1/bots/:id/deploy-skills` 返回渲染后的 `Bot-{no}`。
- **Rock**：`seagull-identity` 类型 + `rock-bot-manager` checklist（provider key/baseURL/模型名用工号）+ `rock-llm-relay` 路由解析（no→agentBotId）；部署清单/重部署。
- **文档**：AGENT_BOT / CONNECTOR / AGENTS_API / 本 plan / 两个 requirement / dailylog。

## 8. 风险与依赖

1. **存量 bot 工号回填**：manifest 9 的 migration 要给既有 bot 补工号（按创建顺序或 seed 顺序），必须幂等且不撞号；回填失败会导致 bot.show/模型名缺工号。
2. **模型名变更的兼容期**：`modelName` 从 name 改工号后，已部署的执行器 cordis 仍是旧 name → 需「清理重部署」（REQ-0211 步骤 5）落地才生效；中间版本不重部署则无副作用（旧配置继续可用）。
3. **无工号回退**：rock `getLlmProxy` 在 `ref.no` 缺失时回退 `ref.name`，保证本地 bot / 未迁移 bot 不崩。
4. **跨仓库**：REQ-0210 只改 seagull 仓库，REQ-0211 只改 `workspace/rock`；两者应同批发布，避免中间版本「工号已生成但模型名仍用 name」。
5. **依赖**：REQ-0211 依赖 REQ-0210 的 claims `no` 契约（可按契约先行实现，联调前确认端点已上线）。`builtin.agent.bot.show` 依赖 MCP 端点鉴权（REQ-0174 已上线，`agent-api-key` 模式可直接取 `auth.agentId`）。

## 9. 备注

- 工号「1 个大写字母 + 4 位数字」为默认格式；字母前缀当前固定 `B`，后续如需按团队/类型分前缀可再扩展（本轮不做）。
- `Bot-{no}` 是「模板 + 部署时实例化」：seed 存一份带占位符的模板，云端按 bot 数据渲染成每 bot 独立的 `bot-{no}` skill；`bot.show` 仍保留作为「最新身份」的动态兜底（自更新时拉最新数据）。
- **修订（2026-12-09，fix）**：DSH 的 skill name 只接受 `^[a-z0-9]+(?:-[a-z0-9]+)*$`，原实现渲染出的 frontmatter `name: Bot-{no}`（含大写）会被 dsh 直接丢弃。现改为：部署文件 frontmatter `name`、目录、slug 全部为小写 `bot-{no}`，激活命令为 `/bot-{no}`；标题/描述同样用小写 `bot-{no}`；`bot.show(withTemplate)` 的 `templateMarkdown` 返回**含 frontmatter 的完整 markdown**。Rock 同步改为「暂存文件 + 会话 source→target 原子替换」，不再把 skill 正文塞进部署 prompt。详见 `docs/dailylog/day/2026-12-09.md`。
- **修订（2026-12-09，enhance / REQ-0214）**：进一步消除对外暴露的内部 id——① 身份 skill 正文 `项目：{projectId}` → `项目：{projectSlug}`（`bot.show` 同时返回 `projectSlug`）；② dsh/codex/opencode 三个部署说明里的 MCP server 名 `seagull-{no}`、env 键 `ROCK_{no}_API_KEY` / `ROCK_{no}_MCP_KEY`、baseURL `/v1/bots/{no}` 全部从 `agentBotId` 改为工号 `no`；`agentBotId` 仅保留为云端端点内部键（relay 内部解析 no → agentBotId）。`manifest.json` version 9 → 10 触发 migration 重灌 seed skill 内容。详见 `REQ-0214_PROJECT_SLUG_AND_EXECUTOR_NO_KEYS.md`。
