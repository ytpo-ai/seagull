# Development: CONNECTOR_REQ-0100_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0100 执行器「调试」按钮 + 专属助理单工具 LLM 调试循环](../requirement/REQ-0100_ROCK_RUNNER_DEBUG.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_RUNNER_DEBUG_PLAN](../plan/ROCK_RUNNER_DEBUG_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 开发日期 | 2026-11-20 |
| 状态 | 已完成（待宿主机手动 boot 验证专属助理 LLM 链路） |

## 2. 实现摘要

`rock-tool-inventory` 的 `detect()` 只探测「安装 + 启动」状态，从不做「实际调用」冒烟测试，导致执行器（尤其 `dsh`）显示「已安装 + 运行中」却真正委派失败时无感知、无排查入口。

本次在执行器检测列表**每个执行器行**新增「调试」按钮：点击后由专属助理（`assistant` preset，`tool-bash` + `tool-ask-user`）对单个执行器发起 LLM 调试循环——走 Rock 与该工具的服务通信通道（常驻 daemon/server）冒烟测试 → 诊断失败 → 尝试修复（必要时 `ask-user` 请求人工操作）→ 复测 → 回严格 JSON；面板内联展示进度（当前 shell 命令）与结果（`Tag` 成功/失败 + 结论 + 查看会话）。

复用 `detect()` 的既有「拉专属助理会话 + `session/event` 记录」模式，仅把探测目标从「全量工具状态表」换成「单工具调试结果」，并让 `detect`/`debugTool` 互斥避免并发拉起多个助理会话。

## 3. 代码改动点

### Rock（`workspace/rock`）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-tool-inventory/src/types.ts` | 新增 `DebugResult`（`id`/`ok`/`summary?`/`diagnostic?`/`finishedAt?`）与 `DebugState`（`running`/`toolId?`/`sessionId?`/`result?`/`progress`/`error?`） |
| `packages/rock/rock-tool-inventory/src/detect.ts` | 新增 `debugPrompt(tool)`（冒烟测试→诊断→修复→复测→回 JSON）、`parseDebugResult(text, tool)`（严格解析、失败降级 `ok:false`）、`extractJsonObject` 辅助 |
| `packages/rock/rock-tool-inventory/src/index.ts` | 新增 `debugTool(id)`/`debugState()` Remote；`launchAssistant(prompt)` 泛化；`recordDetectEvent` 按会话 id 分流 detect/debug；`finalizeDebug()` 结算；`detect`/`debugTool` 互斥 |
| `packages/rock/rock-tool-inventory/src/client/ToolInventorySection.tsx` | 每行「调试」按钮（`state !== 'missing'` 展示）+ 调试进度行（复用 `ProgressRow`）+ 结果行（`DebugResultRow`：`Tag` + 结论 + 查看会话）；调试中其余按钮禁用 |
| `packages/rock/rock-tool-inventory/src/client/locales.ts` | 新增 `debug.action`/`debug.running`/`debug.pass`/`debug.fail`（中英） |
| `packages/rock/rock-tool-inventory/src/client/rock-tool-inventory.module.css` | 新增 `.debugResult`/`.debugToolId`/`.debugDetail`，走 `--dsw-*` token |
| `packages/rock/rock-tool-inventory/tests/detect.spec.ts` | 补 `debugPrompt`/`parseDebugResult` 用例（6 个） |

### 文档（`docs/`）

| 文件 | 改动说明 |
|------|----------|
| `docs/plan/ROCK_RUNNER_DEBUG_PLAN.md` | 新增：执行器「调试」按钮计划 |
| `docs/requirement/REQ-0100_ROCK_RUNNER_DEBUG.md` | 新增：需求拆解 + 验收条件 |
| `docs/requirement/_INDEX.md` | 登记 REQ-0100 + 更新合计/下一个编号 |
| `docs/feature/CONNECTOR.md` | 追溯表新增 REQ-0100 行 |
| `docs/dailylog/day/2026-11-20.md` | 追加当日工作记录 |

## 4. 验证结果

- [x] 单元测试通过：`rock-tool-inventory` + `rock-bot-manager` 共 47/47（含新增 6 个 debug 用例）
- [x] TypeCheck 通过：`tsc -b`（host + client 两个 face）0 错（先 `generate-typert` 再生 Typert remote-client 声明）
- [x] Lint 通过：`oxlint` 0 warning / 0 error
- [ ] 宿主机手动 boot 验证（专属助理 LLM 链路 + 面板交互）——依赖 `seagull-cloud` 路由 + 专属助理 agent 同步

## 5. 踩坑记录

- **调试语义必须对齐「服务通信」而非「子进程」**：初版 `debugPrompt` 让助理「用命令 `dsh` 执行一次最小任务」，实测导致助理走 `dsh --profile headless` 一次性子进程冒烟——这与产品「Rock 与外部工具常驻 daemon/server 服务通信」的设定不匹配。修正为：`ToolDescriptor` 新增 `serviceHint`（每工具的服务通信方式），`debugPrompt` 明确禁止一次性 CLI 子进程、要求走服务通道冒烟（`codex` daemon socket / `dsh` `dsh web` Remote API / `opencode` REST server）。
- **Typert remote-client 声明是构建产物**：新增 `@Remote` 方法后，`client/index.ts` 注入的 `ctx.remote.rockToolInventory` 仍引用旧的 `lib/typert.remote-client.d.ts`，client 侧 typecheck 报「missing debugTool/debugState」。需先跑 `tsx scripts/generate-typert.ts` 再生声明再 typecheck（`lib/` 为 gitignore 产物，不进入提交）。
- **`exactOptionalPropertyTypes` 与可选字段赋值**：`DebugState.toolId?: string` 在 `exactOptionalPropertyTypes` 下不能直接赋 `string | undefined`；`finalizeDebug()` 里 `this.debugToolId` 是 `string | undefined`，需用条件展开（`...(toolId === undefined ? {} : { toolId })`）收敛类型。
- **oxlint `no-unnecessary-condition`**：`debugging && debug?.toolId === tool.id` 被判为「非空值上的多余可选链」（`debugging` 由 `debug?.running` 派生）；改成 `debug?.toolId === tool.id && debugging` 顺序后消除。
- **互斥的必要性**：detect 与 debug 都拉专属助理会话，若不互斥可能并发拉起多个助理会话污染会话列表；两边入口都加了 `running` 守卫。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
