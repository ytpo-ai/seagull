# Development: CONNECTOR_REQ-0090_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0090 Rock 复用 dsh web Remote API 作为 DSH 常驻执行后端](../requirement/REQ-0090_ROCK_DSH_WORKER.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_DSH_WORKER_PLAN](../plan/ROCK_DSH_WORKER_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 开发日期 | 2026-11-19 |
| 状态 | 已完成 |

## 2. 实现摘要

分两步：先**摸清 `dsh web` Remote API 契约**（REQ-0090 第一步），再**实现 rock 侧常驻 adapter**（路线 A：复用 `dsh web` Host 的 HTTP/WS Remote API）。

**契约调研结论**（详见 [ROCK_DSH_WEB_REMOTE_API.MD](../technical/ROCK_DSH_WEB_REMOTE_API.MD)）：核心协议为 Typert，unary 走 `POST /api/<ns>/<method>`（`client-request`/`server-response` envelope），流式走 `WS /api/remote.mux`；鉴权 = `GET /connect?token=<launchToken>` 换签名 v2 cookie；`@deepseek-ai/dsh-sdk-client` 是子进程协议、不能连 web Host，必须自实现 HTTP/WS 传输。

**adapter**：新增 `@deepseek-ai/dsh-subagent-dsh-remote`，以**非子进程**方式委派 DSH：

- **鉴权**：`GET /connect?token=<launchToken>&interactions=none` → `Set-Cookie` 换取 v2 cookie，后续请求带 `Cookie`。
- **派发/回执/取消**：`session/create`（`cwd`=父工作区）→ `session/prompt` → 轮询 `session/wait`（阻塞到 `idle`/`input-required`/`timeout`）→ `session/cancel`。
- **结果映射**：`wait.reason` → stopReason（`idle`→completed、`input-required`→error）；输出 = 最新非空 `assistant/message` 事件的 text 部分。
- **生命周期**：dispose 只 `session/cancel`，不关 Host、不销毁会话（Remote API 无 dispose 端点，会话驻留共享 Host 上 GUI 可见）。

## 3. 代码改动点

### Rock（`workspace/rock`）

| 文件 | 改动说明 |
|------|----------|
| `packages/subagent/subagent-dsh-remote/src/index.ts` | 插件入口：Config schema、connect（token→cookie）、provider 注册、`start()` |
| `packages/subagent/subagent-dsh-remote/src/client.ts` | Typert unary 客户端：`connectRemote`/`DshRemoteClient`（createSession/prompt/wait/cancel）+ envelope 校验 + `extractAssistantOutput` |
| `packages/subagent/subagent-dsh-remote/src/run.ts` | `startDshRemoteRun`：textTask / `session/wait` 轮询 / 输出选择 / stopReason 映射 |
| `packages/subagent/subagent-dsh-remote/src/failure.ts` | 结构化失败模型 + 安全诊断（不 echo Remote error message） |
| `packages/subagent/subagent-dsh-remote/src/types.ts` | wire + 配置类型 |
| `packages/subagent/subagent-dsh-remote/tests/{client,run,index}.spec.ts` | 15 个单测（connect cookie / envelope / 生命周期 / 取消 / 注册 HMR） |
| `packages/subagent/subagent-dsh-remote/{package.json,tsconfig.json,README.md,README.zh.md,README.i18n.yaml,locale/*.json}` | 包骨架 + 双语 README + 8 语言 locale |
| `packages/bundle/rock-app/cordis.patch.yml` | 注册 `subagent-dsh-remote`（providerName `dsh-remote`）+ `preset-rock-dsh-remote` |
| `tsconfig.base.json` / `tsconfig.host.json` | 新增 package 的 paths / host aggregate 引用 |
| `scripts/product-package-policy.ts` / `scripts/gen-doc-graphs.ts` | 分类为 optional；加入 subagent provider 实现列表 |

### 文档（`docs/`）

| 文件 | 改动说明 |
|------|----------|
| `docs/technical/ROCK_DSH_WEB_REMOTE_API.MD` | 新增：`dsh web` Remote API 契约调研（鉴权/传输/端点/外部可调用性） |

### 附带修复（`workspace/rock`）

| 文件 | 改动说明 |
|------|----------|
| `packages/client/ui-sidebar/tests/pointer-scrollbars.client.spec.tsx`、`sidebar-root.client.spec.tsx` | 补 `showNewSession` 字段（既有 client aggregate typecheck 失败，阻塞 `build:check`，与 REQ-0090 无关但需一并修复才能过门禁） |

## 4. 验证结果

- [x] 单元测试通过（15/15）
- [x] Lint / TypeCheck 通过（oxlint 0 错；host + client aggregate 0 错）
- [x] `build:artifacts` + `build:check` 通过
- 验证说明：单测用 scripted `fetch` 模拟 Typert envelope（含 rpcId echo）；未跑真实 `dsh web` Host 组合测试（需 launch token）。

## 5. 踩坑记录

- **launch token 只从 stdout 暴露**：`dsh web` 启动打印 `.../?token=<T>`，无 env/文件/CLI 出口；adapter 通过 `token` 配置（`ROCK_DSH_REMOTE_TOKEN`）传入，`start()` 时为空才 fail-loud（延迟到实际委派，避免拉爆 rock-app bundle 启动）。
- **Remote API 无 dispose 端点**：grep 全部 `@Remote` 无 dispose/close；dispose 只能 `session/cancel`（停 turn）+ 会话驻留，符合「GUI 可见」要求。
- **回执选型**：`session/wait` 是 unary 阻塞轮询（默认 30s 超时），比 WS `session/follow` 更简单，首版据此**未实现 WS mux**；模型级 stop reason（max-tokens vs completed）暂未从 `turn/end` 区分，记入 README Known Limitations。
- **`showNewSession` 既有 client 测试回归**：commit `b5abfa56c0` 给 `ui-sidebar` 加了 `showNewSession` inject 但未更新测试 fixture，导致 `tsc -p tsconfig.client.json` 失败，阻塞 `build:check` 门禁。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| 2026-11-19 | `ui-sidebar` 测试 fixture 缺 `showNewSession`，阻塞 client aggregate typecheck | —（直接修复，无独立 fix 文档） |
