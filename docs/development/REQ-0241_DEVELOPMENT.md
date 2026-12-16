# Development: REQ-0241_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0241_DEVELOPMENT |
| 关联 Requirement | [REQ-0241](../requirement/REQ-0241_RELAY_PROJECT_TOKEN_GATE.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_PROJECT_PERMISSION_PLAN](../plan/BOT_PROJECT_PERMISSION_PLAN.md)（PLAN-0301） |
| 所属项目 | Seagull + Rock |
| Agent Name | lead |
| Agent Session | 6b20e4885dab153d44c10793-3470278f-6aa1-4aaf-8ac3-5dc506c91436 |
| 开发日期 | 2026-12-16 |
| 状态 | 已完成 |

## 2. Commit 记录

| Commit | 说明 |
|--------|------|
| `ec9d431f96`（rock） | feat(rock): relay 项目 token 门禁与 A 场景派发校验注入 |

## 3. 实现摘要

- relay 在 `forward()` 前对项目 bot 做 token 门禁：从 chat-completions `messages`、Anthropic `system`/`messages`、responses `input`（含文本与工具结果）提取标记，前 10 条消息内按 `HMAC-SHA256(botAuthKey, "<projectId>|<botNo>|<ts>")` 校验项目启用、key、归属 bot 与 TTL（含 ±5min 时钟偏差）。
- 项目 bot 无 token 且无身份 skill → 立即 401 `project_token_required`；有身份 skill → 宽限 3 次请求，超限仍无有效 token 拒绝；全局 bot 无 token 放行，带 token 则校验并声明项目。
- 校验成功按 `(agentBotId, sessionId)` 缓存（`rockSessionId ?? toolSessionId ?? anonymous`），同一会话后续请求不再重复校验；拒绝对话记带 `error` 的转发日志并返回 OpenAI/Anthropic 兼容错误体（无效/过期 401 `project_token_invalid`，项目未启用 403 `project_disabled`）。
- 校验通过时向云端转发可信 header `x-seagull-project-id`；relay 插件注入 `resolveBotScope`（identity 的 `projectId`/`no`）、`resolveProjectAuth`（project-manager 的 activation + 项目密钥文件），新增 TTL/偏差/扫描条数/宽限次数的 cordis.yml 配置。
- `rock-project-manager` 新增非 Remote 的 `resolveProjectAuth(projectId)`，从 activation 状态与 `.seagull/project.json` 解析启用状态和 `botAuthKey`（key 不出现在任何 Remote 响应）。
- `rock-tasks.runTask` 在派发前拉取任务、校验 bot 归属（项目 bot 只允许自己项目的任务；全局 bot 可执行项目和全局任务；项目 bot 不能执行全局任务）与项目启用状态；项目任务在启动 session 时生成 token 标记并注入 `taskPrompt`，全局任务不注入。

## 4. 代码改动点

### Rock

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-llm-relay/src/types.ts` | 新增 `ProjectBotScope`/`ProjectAuth`/`ProjectTokenClaim`/`SessionBinding`/拒绝码与 relay 配置字段；新增 `x-seagull-project-id` header 常量 |
| `packages/rock/rock-llm-relay/src/relay.ts` | 实现标记提取（三协议）、HMAC/归属/TTL 校验、会话缓存、宽限计数、拒绝响应与转发 header；导出校验辅助函数与默认值 |
| `packages/rock/rock-llm-relay/src/index.ts` | 注入 `resolveBotScope`/`resolveProjectAuth` 与 token 时序配置 |
| `packages/rock/rock-project-manager/src/activation.ts` | 新增 `readProjectAuthFile` 读取 `.seagull/project.json` 的 `projectId`/`botAuthKey` |
| `packages/rock/rock-project-manager/src/index.ts` | 新增 host-only `resolveProjectAuth(projectId)`（activation + secret file + synced key 兜底） |
| `packages/rock/rock-project-manager/src/types.ts` | 新增 `ProjectAuth` 类型 |
| `packages/rock/rock-tasks/src/project-token.ts`（新增） | 项目 token 标记生成（与 Go 工具/relay 同协议）与 bot/任务归属判定 |
| `packages/rock/rock-tasks/src/index.ts` | `runTask` 派发前归属/项目启用校验；`launchSession` 生成 token 并注入 `taskPrompt` |
| `packages/rock/rock-tasks/src/types.ts` | 新增 `rockTasks/botNotAllowed`、`rockTasks/projectNotEnabled` 错误码 |
| `packages/rock/rock-llm-relay/README.md`、`rock-project-manager/README.md`、`rock-tasks/README.md` | 同步 token 门禁配置/行为、`resolveProjectAuth` 与派发校验说明 |
| `packages/rock/rock-llm-relay/tests/project-token-gate.spec.ts`（新增） | 11 个用例：立即拒绝、宽限、缓存、无效 token、全局 bot、三协议提取、扫描范围 |
| `packages/rock/rock-tasks/tests/project-token.spec.ts`（新增） | 归属矩阵 + 标记格式/HMAC |
| `packages/rock/rock-tasks/tests/dispatch.spec.ts`（新增） | 4 个派发用例：跨项目拒绝、项目 bot 拒绝全局任务、项目未启用拒绝、prompt 注入 token |
| `packages/rock/rock-project-manager/tests/activation.spec.ts` | 新增 secret 文件 auth 字段读取/畸形文件用例 |

### 配置 / 接口

| 变更 | 说明 |
|------|------|
| relay `Config` | 新增 `projectTokenTtlMs`（24h）、`projectTokenSkewMs`（5min）、`projectTokenScanMessages`（10）、`projectTokenGraceRequests`（3） |
| 转发 header | 校验通过时新增 `x-seagull-project-id` |

## 5. 验证结果

- [x] Rock 受影响包单元测试通过：`rock-llm-relay`、`rock-tasks`、`rock-project-manager` 共 11 个测试文件 / 81 个用例（含新增 17 个用例）。
- [x] 改动文件 oxlint 通过（0 warning / 0 error）。
- [x] 受影响三个包的 `tsc -b` 未出现本次改动相关类型报错（仓库全量 typecheck 受工作区 node_modules 缺少第三方依赖影响，与本次改动无关）。
- 验收对应：项目 bot 无 token 且无身份 skill 立即 401；有身份 skill 宽限 3 次后拒绝、宽限内 token 通过并缓存；全局 bot 无 token 放行、带 token 校验并声明项目；`runTask` 归属/启用校验与 prompt token 注入均有单测覆盖。

## 6. 踩坑记录

- `runTask` 原先在 `postTaskAction` 之后才拿到任务；归属校验要求派发前完成，因此新增 `fetchTask` 先查询员工任务队列再校验。
- 同一会话重复请求若消息数不变，relay 的指纹会话会生成新代数；token 缓存与宽限计数使用 `x-rock-session-id`/`x-session-id` 优先，避免依赖指纹派生的代数 id。
- 项目 bot 的 token 必须在启动 session 时用最新的 `resolveProjectAuth` 生成；启用检查与项目密钥检查放在派发前，避免任务已分配却无法启动。
- 身份 skill 判定只授予有限宽限，不替代 token 校验；skill 文案里的协议占位符不可被当作有效标记（正则要求 64 位 hex 签名）。

## 7. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
