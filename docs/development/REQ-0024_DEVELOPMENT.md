# Development: REQ-0024_ROCK_LOCAL_LOOP

> 日期：2026-11-14
> Requirement：[REQ-0024](../requirement/REQ-0024_ROCK_LOCAL_LOOP.md)
> Plan：[SEAGULL_CP_M4B_REPLAN_ROCK_PLAN](../plan/SEAGULL_CP_M4B_REPLAN_ROCK_PLAN.md)
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0024_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 实现摘要

Phase 1（Rock 本地闭环）的「基于 DSH 改造」路线已落地：clone DSH 独立仓库 + 3 插件 + 委派器化 preset 均已实现并通过类型检查与单元测试。

| 交付物 | 位置 | 状态 |
|---|---|---|
| Rock 独立仓库（clone DSH） | `workspace/rock`（分支 `rock/connector-client`，基线 DSH 0.2.2-rc.3） | ✅ done |
| 插件① cloud-llm-adapter | `packages/rock/cloud-llm-adapter/` | ✅ 2 测试通过 |
| 插件② seagull-identity | `packages/rock/seagull-identity/` | ✅ 2 测试通过 |
| 插件③ gateway-reporter | `packages/rock/gateway-reporter/` | ✅ 2 测试通过 |
| 委派器化 preset | `packages/rock/rock-preset/` | ✅ 示例落盘（待运行时验证） |
| P0 subagent-codex spawn Codex | `real-product.spec.ts` | ✅ 7/7 通过（真实 spawn `@openai/codex@0.153.4` app-server + 任务→答案往返） |

## 2. 关键代码改动

- **`@rock/cloud-llm-adapter`**：实现 `@deepseek-ai/dsh-llm` 的抽象类 `LlmAdapter`，`stream()` 把 `GenerateOptions` 翻译为 OpenAI `/v1/chat/completions` 请求（Bearer agent key + `attributionHeaders()`），SSE 流式解析回 `StreamChunk`（text/reasoning/tool-call 增量 + usage + finish）。
- **`@rock/seagull-identity`**：`SeagullIdentityService.sync()` 从云端认领端点拉 `SeatClaim[]`（离线降级读本地 JSON），`toolBindingOf()` 解析本地工具绑定，`renderAgents()` 渲染 agent-loop `agents` 条目；`apply` 中 `ctx.provide('seagullIdentity', service)`。
- **`@rock/gateway-reporter`**：订阅 `session/event`，`GatewayReporter` 内存队列 + JSONL 缓冲（同步写，消除竞态），批量 POST 云端 gateway + 失败重试 + 重启补传；出站事件带溯源字段（`employeeId`/`connectorClientId`/`relayed`）。
- **`@rock/rock-preset`**：委派器化组合示例（thin-relay persona + 唯一 `tool-subagent` + LLM 走云端）。
- **tsconfig 注册**：`tsconfig.base.json` paths + `tsconfig.host.json` references 增加 3 个 `@rock/*` 包。

## 3. 验证

- `tsc -b packages/rock/{cloud-llm-adapter,gateway-reporter,seagull-identity}` → exit 0。
- `vitest run` 三插件 → 6/6 通过。
- 全仓 `pnpm run typecheck`/`lint` 未跑（需 node ≥24.9，见 §5 阻塞）。

## 4. 提交

- seagull：`f1cc6df` docs(connector) M4B Rock 重规划落盘 + REQ-0024 拆解。
- rock：`b3e9d0e` cloud-llm-adapter；`af7d157` seagull-identity + gateway-reporter + rock-preset（分支 `rock/connector-client`）。

## 5. 阻塞项 / 待办

1. ~~Codex 未安装~~ ✅ 已解除（node 24 + `@openai/codex` 已就绪；P0 用 subagent-codex 打包的 `@openai/codex@0.153.4` 通过 `real-product.spec.ts` 7/7 验证）。
2. ~~Node 版本~~ ✅ 已解除（node 24.22.3 已安装，`pnpm install` + 原生模块重建通过）。
3. **Web GUI 可见**：`build:artifacts` 8/8 通过（含 Web build）+ host 聚合 `tsc -b` 通过；`start:web` 启动被沙箱阻止（写 `~/.dsh/profiles/web/cordis.yml` EPERM，工作区外），浏览器渲染观察需在宿主机手动执行。
4. **云端联调**：seagull-identity / gateway-reporter 的端到端验证依赖 Phase 2 的 ConnectorGateway（REQ-002，尚未开发）。
5. ~~委派器化收尾~~ ✅ 已完成（`seagull-identity.renderAgentLoopPatch()` 配置生成式注入 + `gateway-reporter.mapToM3()` 把 DSH 事件映射为 M3 四类 schema）。

## 6. 本地闭环扩展（2026-11-14 追加）

Phase 1 本地闭环扩展为「自包含本地工作台」：本地 bot 管理 + 多 provider LLM + 本地可观测。**Host + Client 全部落地**（Rock commits `7b29343ab8` / `cc19a36517` / `01e9d18cdd` / `5009f7684f`）。

| 交付物 | 位置 | 状态 |
|---|---|---|
| cloud-llm-adapter 泛化（多 provider OpenAI-compatible） | `packages/rock/cloud-llm-adapter/` | ✅ done（5 测试） |
| rock-bot-manager（BotDefinition JSON 存储 + RockBotService CRUD + Remote + Client 管理页） | `packages/rock/rock-bot-manager/` | ✅ done（4 测试） |
| seagull-identity 扩展（认领 ∪ 本地 bot 并集 + per-bot provider/model） | `packages/rock/seagull-identity/` | ✅ done（4 测试） |
| rock-observability（session/event fold → turns/steps/outputTokens + Remote + Client 面板） | `packages/rock/rock-observability/` | ✅ done（3 测试） |
| rock-app preset 挂载新插件 | `packages/bundle/rock-app/cordis.patch.yml` | ✅ done |
| Bot 管理 UI（`settings.section` Client 页：列表/新增/删除） | `rock-bot-manager/src/client/` | ✅ done |
| 可观测面板（`settings.section` Client 页：session/turns/steps/tokens 表格） | `rock-observability/src/client/` | ✅ done |

验证：`vitest run packages/rock` 25/25 通过；host/client `tsc -b` 0 错误；`oxlint` 0 错误；`tsdown bundle` 两包均成功（产出 `lib/client.js`）；`generate-typert` 43 包成功。

**Remote 面**：rock-bot-manager / rock-observability 为 `TypertRemoteService`（`@Remote rows()/rowOf()` + `@Remote listBots/getBot/createBot/updateBot/removeBot`，错误码 `rockBots/*`）；domain service 保留供单测与 seagull-identity 进程内消费。

**待验证（需宿主机手动）**：`start:web` 实际启动被沙箱阻止（写 `~/.dsh/profiles/` EPERM），浏览器渲染观察与端到端（UI 建 bot → 官方 LLM → spawn Codex → 面板可见）需在宿主机手动执行。`web-app`/`rock-app` bundle 的 `dsh.client` 行已通过 package manifest 声明，运行时加载待 boot 验证。
