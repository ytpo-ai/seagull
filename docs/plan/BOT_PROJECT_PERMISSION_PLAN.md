# Plan: BOT_PROJECT_PERMISSION_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0301 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-a707147b-6dc9-453b-ba53-87ea8833b1d3 |
| 状态 | done |
| 优先级 | high |
| 创建日期 | 2026-12-16 |

## 2. 背景

bot 权限三轴（职级 / 归属 / 场景）中，**目录约束**目前缺失：项目专属 bot 可以（也可能污染记忆地）在任意目录工作。本次要为项目专属 bot 落地「只在自己归属的项目工作目录内工作」。

**硬约束（已写入 `AGENTS.md`「功能边界」）**：功能设计不修改 Agent 执行器代码（DSH / Codex / OpenCode / Pi 等执行引擎本体），所有实现只落在 **seagull 云端 + rock 本地工作台 + 执行器配置**。因此本方案不碰执行器内核，改用「项目凭证 + token + rock relay 门禁」：

- 项目专属 bot **不接受场景 C**（纯 LLM 中转，无身份技能）。
- 场景 A（Rock 派发）/ B（主动发起 + `bot-{no}` 身份技能）都要求会话上下文携带一个由**项目 bot-auth-key** 派生的 token，rock 的 loopback relay 校验通过后才放行该 bot 的 LLM 请求。
- token 生成依赖项目目录内的 `.seagull/project.json`（内含 key），从而把「bot 能用」绑定到「会话在项目工作目录内」。

## 3. 目标

1. 项目专属 bot 只在项目目录内工作：A/B 场景经 token 校验，C 场景被 relay 拒绝。
2. Rock 项目「启用」后写入 `.seagull/{project.json, tasks}`；顺带把历史 `.tasks` 迁移为 `.seagull/tasks`。
3. token 工具是**不依赖环境的独立二进制**（Go），源码入 seagull 仓库、CI 构建产物发 GitHub Releases，身份 skill 描述下载与生成步骤。
4. relay 按 `(sessionId, agentBotId)` 缓存校验结果，同一会话只验一次。

## 4. 执行步骤

1. [x] 云端项目凭证：`Project` 增加 `botAuthKey`（secret），生成/轮换；connector `gateway/projects` 同步给 Rock。
2. [x] Rock 项目启用：启用 / 停用 / 重置密钥；启用时写 `.seagull/project.json` + 建 `.seagull/tasks`；`.tasks` → `.seagull/tasks` 幂等迁移。
3. [x] token 二进制工具（Go）+ 身份 skill 生成 token 的「默认第一步」文案。
4. [x] relay 项目 token 校验门禁（A/B 通过、C 拒绝）+ A 场景派发归属校验与 token 注入。
5. [x] 测试验收（relay 校验单测、rock 启用/迁移单测、Go 二进制单测）+ 文档更新。

## 5. 文件级实施指导

> 以下按 requirement 分组；development 在独立 session 执行，按此表逐文件改动即可，无需重读代码。

### 5.1 token 协议与常量（三处共用，先冻结）

- 标记格式（唯一、机器可解析，出现在会话消息文本里）：
  ```
  [SEAGULL-BOT-AUTH v1 project=<projectId> bot=<no> ts=<epochMs> sig=<hex>]
  ```
- 签名：`sig = hex(HMAC-SHA256(botAuthKey, "<projectId>|<botNo>|<epochMs>"))`（小写 hex）。
- TTL：24h（可配），时钟容忍 ±5min。
- relay 扫描会话前 **10** 条消息找标记；项目 bot 且无身份 skill 时**立即拒绝**，有身份 skill 时宽限 **3** 次 LLM 请求。
- 二进制名：`seagull-bot-token`；release tag：`bot-token-v<semver>`；资产 `seagull-bot-token-<os>-<arch>[.exe]` + `.sha256`。

### 5.2 REQ-0239 项目凭证与 `.seagull` 目录（基础层）

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/src/shared/schemas/project.schema.ts` | 新增 `botAuthKey?: string`（secret，默认 `select: false`） | `Project.botAuthKey` | 字段存在且默认不 select |
| `app/backend/src/modules/projects/projects.service.ts` | 创建时生成 `botAuthKey`（随机 `sk-proj-` 前缀），新增 `rotateBotAuthKey(projectId)`；`toProjectResponse` 剔除该字段；新增内部方法 `getBotAuthKeys(ids): Record<id,key>` | `rotateBotAuthKey` 返回新 key；`GET /projects` 不含 key | 普通项目列表不回显 key；轮换后旧 key 失效 |
| `app/backend/src/modules/projects/dto/project.dto.ts` | 确保 DTO 不含 `botAuthKey` | — | typecheck 通过 |
| `app/backend/apps/agents/src/modules/tools/internal-api-client.service.ts` | 新增 `listProjectSecrets(employeeId)` 调用内部端点取员工可见项目的 key | `listProjectSecrets -> { id, botAuthKey }[]` | 仅员工可见项目返回 key |
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts` | `pollProjects` 返回项追加 `botAuthKey`（connector key 鉴权，安全） | `{ projects: [{ id, name, slug, botAuthKey }] }` | Rock 同步可拿到 key |
| `packages/rock/rock-project-manager/src/types.ts` | `ProjectRow`/同步类型增加 `botAuthKey?`；新增 activation 状态类型 | `ProjectActivation { projectId, enabled, activatedAt, keyId }` | 类型齐 |
| `packages/rock/rock-project-manager/src/projects.ts` | `projectsFrom` 透传 `botAuthKey` | — | 单测覆盖 |
| `packages/rock/rock-project-manager/src/index.ts` | 新增 Remote `enableProject/disableProject/rotateBotAuthKey`；`enableProject` 写 `.seagull/project.json`；activation 状态落 `.rock/project-activations.json`（不被 sync 覆盖） | `enableProject(projectId)` 幂等 | 启用后文件就位、状态持久化 |
| `packages/rock/rock-project-manager/src/client/{ProjectsSection.tsx,locales.ts,rock-project-manager.module.css}` | 项目卡片展示启用状态 Tag；footer 提供「启用 / 停用 / 重置密钥」按钮（enhance：REQ-0239 UI 入口） | `remote.enableProject/disableProject/rotateBotAuthKey` | 按钮按启用态切换、调用后回写卡片 |
| `packages/rock/rock-workspace/src/service.ts` | `.tasks` → `.seagull/tasks`：`resolveTaskPath`/`projectDir`/`syncProjects`/`setProjectDir`/`initialize`；`migrateLegacyTasks` 兼容旧 `tasks/`/`.tasks` | `resolveTaskPath(t,p)` → `<projectDir>/.seagull/tasks/<t>.jsonl` 或 `<root>/.seagull/tasks/<t>.jsonl` | 迁移幂等、旧目录历史保留 |
| `packages/rock/rock-tasks/src/work-records.ts` | `scanTaskFiles` 扫描 `.seagull/tasks` | — | 归档仍可扫描 |

### 5.3 REQ-0240 token 二进制 + 身份 skill 文案

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `tools/seagull-bot-token/main.go`（新增） | 从 cwd 向上找 `.seagull/project.json`，读 `projectId/botAuthKey`；`--bot <no>`；打印固定标记；找不到/未启用 → stderr + 非 0；**不打印 key** | `seagull-bot-token --bot B0005` | `go run . --bot B0005` 输出合法标记；错目录非 0 |
| `tools/seagull-bot-token/go.mod` + `README.md`（新增） | 仅标准库（crypto/hmac、sha256、json、os、path/filepath） | — | 无第三方依赖 |
| `.github/workflows/release-bot-token.yml`（新增） | tag 触发，构建 linux/darwin/windows × amd64/arm64，生成 `.sha256`，发布 GitHub Releases | 资产命名见 §5.1 | CI 产出全矩阵资产 |
| `app/data/seed/skills/seagull-bot-identity.md` | 新增「项目 token」段（占位 `{projectAuthSection}`），描述下载/校验/运行二进制、把标记放入上下文、失败即停止 | 文案遵循 §5.1 标记格式 | 渲染后含 token 步骤 |
| `app/backend/apps/agents/src/modules/skills/bot-identity.util.ts` | 渲染 `{projectAuthSection}`：仅 `projectId` 非空时输出；含 `{no}`、release tag；全局 bot 输出空 | `buildBotIdentitySkillMarkdown` 增参数 | 全局 bot 不含 token 段；项目 bot 含 |

### 5.4 REQ-0241 relay 门禁 + A 场景派发

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `packages/rock/rock-llm-relay/src/types.ts` | 新增 token 校验结果 / 会话绑定类型、config 扩展（TTL/scan/grace） | `ProjectTokenClaim`, `SessionBinding` | 类型齐 |
| `packages/rock/rock-llm-relay/src/relay.ts` | 在 `handle()` forward 前，对项目 bot 做 token 校验；实现标记提取（三协议消息文本）、HMAC 校验、会话缓存、宽限计数、拒绝响应 | 无 token → 401/403（`project_token_required`/`project_token_invalid`/`project_disabled`） | C 拒绝、B 宽限后通过、缓存后不重复验 |
| `packages/rock/rock-llm-relay/src/index.ts` | 注入 `resolveBotScope(agentBotId)`（identity 的 projectId/no）、`resolveProjectAuth(projectId)`（activation store）、verifier；转发时把可信 `x-seagull-project-id` 带上 | — | 组装后 relay 可用 |
| `packages/rock/seagull-identity/src/types.ts` | 确认 `SeatClaim.projectId`/`no` 已透出（已有则不改） | — | relay 可取 bot 归属 |
| `packages/rock/rock-tasks/src/index.ts` | `runTask` 前校验 bot 归属（`bot.projectId === task.projectId` 或 bot 全局；其他拒绝；全局任务仅全局 bot）；`launchSession`/`taskPrompt` 对项目任务生成并追加 token 标记 | 项目任务要求项目已启用 | A 场景带 token、归属校验生效 |

### 5.5 REQ-0242 项目卡片「设置」抽屉收敛 + 下架启用/停止/重置 + 部署默认可用（enhance）

> 背景：卡片三操作（设置目录 / 启用·停用 / 重置密钥）收敛为一个「设置」抽屉；「启用/停止」语义被误用作「部署/派发」前置门禁，本次下架 UI，改为「默认部署专属 bot 即能访问 LLM」。

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `packages/rock/rock-project-manager/src/index.ts` | `resolveProjectAuth` 解耦 `enabled` 与 `botAuthKey`（file 优先、synced 兜底）；`buildProjectToken` 去 `enabled` 判断；新增 host-only `ensureProjectFile(projectId)`（幂等补写 project.json）；`enableProject/disableProject/rotateBotAuthKey` 暂保留 | `ensureProjectFile(id): void`；`ProjectAuth.botAuthKey` 与 `enabled` 解耦 | 缺文件时部署可补写；key 可读即返回 |
| `packages/rock/rock-project-manager/src/types.ts` | 更新 `ProjectAuth`/`ProjectActivation` 注释 | — | typecheck 通过 |
| `packages/rock/rock-project-manager/src/client/{ProjectsSection.tsx,locales.ts,rock-project-manager.module.css}` | 卡片 footer 单一「设置」按钮 → 打开目录抽屉；删除启用/停用/重置密钥按钮与启用状态 Tag；`remote` 注入去掉三个 Remote；locales 增 `settings`/`settings.title`、删启用/停用/重置相关 key | `remote.listProjects/setProjectDir` | 卡片仅「设置」入口；无硬编码文案 |
| `packages/rock/rock-bot-manager/src/index.ts` | 删除 `projectDeployable`/`requireProjectEnabled`；`requireDeployBot` 对项目 bot 调 `ensureProjectFile`；`optionalProjects` 结构类型加 `ensureProjectFile` | 部署不再抛 `rockBots/projectNotEnabled` | 项目未启用也可部署，且缺文件自动补 |
| `packages/rock/rock-tasks/src/index.ts` | `requireProjectTokenInputs`/`projectTokenFor` 去 `enabled` 判断，仅要求 `botAuthKey` 可读 | — | 全局 bot 执行项目任务不受启用影响 |
| `packages/rock/rock-llm-relay/src/{relay.ts,types.ts}` | `verifyProjectTokenClaim` 去 `enabled` 判断（key 缺失才拒绝）；移除 `project_disabled` 死分支 | `ProjectTokenRejectionCode` 收敛 | relay 不因 enabled 拒绝 |
| 各包 `tests/` + README | 更新单测与 README（见 REQ-0242 §3.9/§3.10） | — | 受影响包单测 + lint + typecheck 通过 |

### 5.6 REQ-0250 项目面板「启用/停用」恢复 + 目录重绑定复制 `.seagull` + key 自动收敛（enhance）

> 背景：REQ-0242 下架「启用/停用/重置密钥」后，`.seagull/project.json` 失去手动生成入口。本次恢复「启用/停用」交互（卡片 footer「…」Menu 承载「启用/停用」+「目录设置」），并补「目录重绑定后复制 `.seagull`」与「云端 key 变更自动收敛」两处体验。**本次不做「重置密钥」**（用户明确排除）。文件级指导详见 REQ-0250 §3.1。

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `packages/rock/rock-project-manager/src/index.ts` | `sync()` 尾部新增 `convergeProjectAuthFiles()`（仅改写「已存在文件且 key 不一致」的项目）；`resolver().isProjectEnabled` 改为文件存在判定；新增 `@Remote copySeagullDir` | `copySeagullDir(id, from, to): { copied: boolean }`；`convergeProjectAuthFiles(): void` | 停用不自动启用；key 不一致自动改写 |
| `packages/rock/rock-project-manager/src/activation.ts` | 新增 `copySeagullDir(fromDir, toDir): boolean`（合并式递归复制 `.seagull`） | `copySeagullDir(from, to): boolean` | 源缺失 no-op |
| `packages/rock/rock-project-manager/src/client/{ProjectsSection.tsx,locales.ts}` | footer 改 `Menu`（启用/停用 + 目录设置）；恢复启用状态 Tag；目录变化后弹复制确认框 | `remote.enableProject/disableProject/copySeagullDir` | 卡片仅「…」入口 |
| `packages/rock/rock-project-manager/tests/` + `README.md` | 新增 copy/converge/enabled 用例；同步 README | — | 单测 + lint + typecheck 通过 |

### 5.7 REQ-0258 执行任务弹窗 bot 选择优化（enhance）

> 背景：PLAN-0301 已在后端落地 A 场景派发归属校验（`botMayRunTask`/`assertDispatchAllowed`/`requireBotProjectAuth`），但 Rock 端「执行任务」弹窗的 bot 选择 UI 未同步：仅对「未绑定工具」disable，未按项目归属过滤、未展示 bot 完整信息，且弹窗偏小。本次补齐 UI 层：仅「项目专属（本项目）+ 全局」bot 可选，其余 disabled 并显示原因；弹窗放大、bot 列表改长列表并展示 `{bot名}-{bot id}{执行工具}{模型名}{不可用原因}`。任务必绑定项目（无全局任务场景）。

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `packages/rock/rock-tasks/src/types.ts` | `TaskBot` 增 `no?`/`projectId?`/`projectName?`/`model?`/`modelId?` | `TaskBot { id; name; no?; toolType?; source; projectId?; projectName?; model?; modelId? }` | typecheck 通过 |
| `packages/rock/rock-tasks/src/index.ts` | `listBots()` 内联 service 类型放宽为 `BotRow`（`import type { BotRow } from '@ytpo-ai/rock-bot-manager'`），投影 `no/projectId/projectName/modelId`，`model = row.llm?.modelName ?? row.llm?.model ?? row.modelId ?? ''` | `listBots(): Promise<TaskBot[]>` 带全字段 | 单测覆盖新投影 |
| `packages/rock/rock-tasks/src/project-token.ts` | 新增纯函数 `botSelectionBlock(bot, taskProjectId)`：`toolType===undefined → 'unbound'`；`!botMayRunTask(projectId, taskProjectId) → 'other-project'`；否则 `undefined` | `export type BotSelectionBlock = 'unbound' \| 'other-project'` | 单测覆盖三分支 |
| `packages/rock/rock-tasks/src/client/TasksSection.tsx` | 去掉 run 弹窗的 `Menu`/`botMenu`，改弹窗内 `<ul role="listbox">` 单选列表；每行 `<button disabled={reason!==undefined}>` 展示 `{name}-{no ?? id}` + `Tag(工具)` + 模型名 + 不可用原因 Tag；Modal 加 `className={css.runModal}` `contentClassName={css.runModalContent}` | `onSelect`→`setSelectedBot`；`selectedBot` 状态不变 | 不可选 bot disabled 且显示原因；可选 bot 可点选 |
| `packages/rock/rock-tasks/src/client/locales.ts` | 增 `run.reason.unbound`/`run.reason.otherProject`（中英）；`run.unbound` 可保留 | `RockTasksKey` 增 2 key | `verify-client-ui-i18n` 通过、无硬编码文案 |
| `packages/rock/rock-tasks/src/client/rock-tasks.module.css` | 增 `.runModal`（`width: min(560px,100%); max-height:100%`）、`.runModalContent`（`min-height:0; overflow-y:auto`）、`.botList/.botRow/.botRowSelected/.botRowDisabled/.botRowIdentity/.botRowModel/.botRowBlock`（参照 `rock-bot-manager` 的 deploy 弹窗模式） | — | 弹窗放大、列表可滚动 |
| `packages/rock/rock-tasks/tests/rock-tasks.spec.ts` + `tests/project-token.spec.ts` | 补 listBots 投影用例 + `botSelectionBlock` 三分支用例 | — | 单测全绿 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0239 | 项目凭证（botAuthKey）与 `.seagull` 目录/迁移 | [链接](../requirement/REQ-0239_PROJECT_CREDENTIAL_AND_SEAGULL_DIR.md) | done |
| REQ-0240 | 项目 token 二进制工具 + 身份 skill 文案 | [链接](../requirement/REQ-0240_PROJECT_TOKEN_BINARY_AND_SKILL.md) | done |
| REQ-0241 | relay 项目 token 门禁 + A 场景派发校验/注入 | [链接](../requirement/REQ-0241_RELAY_PROJECT_TOKEN_GATE.md) | done |
| REQ-0242 | 项目卡片「设置」抽屉收敛 + 下架启用/停止/重置 + 部署默认可用 | [链接](../requirement/REQ-0242_PROJECT_CARD_SETTINGS_DRAWER.md) | done |
| REQ-0250 | 项目面板「启用/停用」恢复 + 目录重绑定复制 `.seagull` + key 自动收敛 | [链接](../requirement/REQ-0250_PROJECT_ENABLE_COPY_CONVERGE.md) | in-progress |
| REQ-0258 | 执行任务弹窗 bot 选择优化（项目/全局过滤 + 大弹窗信息列表） | [链接](../requirement/REQ-0258_RUN_DIALOG_BOT_SELECTION.md) | draft |

## 7. 关键影响点

- **后端**：Project schema + service（botAuthKey 生成/轮换/脱敏）。
- **API**：connector `gateway/projects` 增加 `botAuthKey`（仅 connector 链路）。
- **Rock**：workspace 目录迁移、project-manager 启用、tasks 派发、llm-relay 门禁。
- **执行器配置**：身份 skill 文案 + token 二进制下载步骤（不改执行器代码）。
- **文档**：AGENTS.md（已加功能边界）、本 plan、3 个 requirement、feature 追溯表、`docs/guide` 视需要补充。

## 8. 风险与依赖

- **信任模型**：token 是凭证门禁而非文件系统沙箱——能读到项目目录 key 的进程即可生成合法 token；若执行器可跨目录读其他项目 key，则可伪造其他项目 token。这是本约束下的既定边界（不碰执行器内核）。
- `.seagull/project.json` 为密钥文件：必须 gitignore、0600、不进日志/归档；停用/轮换可吊销。
- relay 重启后缓存丢失需能重验：token TTL 覆盖会话生命周期，或持久化 session 绑定（本版先用「早轮消息仍含 token + TTL」兜底，见 REQ-0241 备注）。
- thin-relay 自身走 `cloud-llm-adapter`（不经 loopback relay），按决策**不**接入 token 门禁。

## 9. 备注

- 全局 bot 不受目录约束：C 场景放行；A 场景被派到项目时同样带 token（用于声明工作项目）。
- 项目管理者 / 项目成员在目录约束上等价，`projectRole` 只影响项目内数据权限（后续需求）。
- enhance（2026-12-20，REQ-0250）：恢复 REQ-0242 下架的「启用/停用」交互入口，并补「目录重绑定复制 `.seagull`」与「云端 key 变更自动收敛」；「重置密钥」暂不做。
- enhance（2026-12-22，REQ-0258）：Rock 端「执行任务」弹窗 bot 选择补齐「项目专属（本项目）+ 全局」过滤 + 大弹窗信息列表展示（UI 层对齐 PLAN-0301 已落地的派发归属校验）。
