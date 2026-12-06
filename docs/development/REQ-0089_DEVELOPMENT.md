# Development: CONNECTOR_REQ-0089_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0089 Rock 接入 opencode v2 作为 agent 工具](../requirement/REQ-0089_ROCK_OPENCODE_WORKER.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_OPENCODE_WORKER_PLAN](../plan/ROCK_OPENCODE_WORKER_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 开发日期 | 2026-11-19 |
| 状态 | 已完成 |

## 2. 实现摘要

新增 DSH `SubagentProvider` 包 `@deepseek-ai/dsh-subagent-opencode`，让 Rock 以**非子进程**方式委派 opencode v2 常驻 server：

- **发现 + 鉴权**：读 `~/.local/state/opencode/service.json` 拿 `{ url, password }`（`servicePath` 可配，`url`/`password` 可覆盖），构造 `Authorization: Basic base64("opencode:"+password)`。
- **派发/回执/取消**：`POST /api/session`（`location`=父工作区）→ `POST /api/session/{id}/prompt` → 轮询 `GET /api/session/{id}/message` 直到 `idle` 消息 → `POST /api/session/{id}/interrupt`。
- **结果映射**：`idle.outcome` → stopReason（`succeeded`→completed、`failed`→error、`length`→max-tokens、`content-filter`→refusal）；输出 = 最新非空 `assistant` 消息的 text 部分。
- **生命周期**：dispose 只 interrupt 会话，不杀 opencode server；`service.json` 缺失 / 401 fail-loud。

实现前先用本机真实 opencode v2 server（2.2.5）实测了 create/prompt/poll 消息生命周期，据此确定回执契约（`idle` 消息为权威完成信号）。

## 3. 代码改动点

### Rock（`workspace/rock`）

| 文件 | 改动说明 |
|------|----------|
| `packages/subagent/subagent-opencode/src/index.ts` | 插件入口：Config schema、provider 注册、discover+auth、`start()` |
| `packages/subagent/subagent-opencode/src/client.ts` | REST 客户端：`readServiceFile`/`basicAuthorization`/`OpencodeClient`（createSession/prompt/listMessages/interrupt）+ wire 校验 |
| `packages/subagent/subagent-opencode/src/run.ts` | `startOpencodeRun`：textTask / 轮询回执 / 输出选择 / stopReason 映射 |
| `packages/subagent/subagent-opencode/src/failure.ts` | 结构化失败模型（stage/category/httpStatus）+ 安全诊断 |
| `packages/subagent/subagent-opencode/src/types.ts` | wire + 配置类型 |
| `packages/subagent/subagent-opencode/tests/{client,run,index}.spec.ts` | 24 个单测（discover/Basic/请求分类/消息解析/生命周期/取消/注册 HMR） |
| `packages/subagent/subagent-opencode/{package.json,tsconfig.json,README.md,README.zh.md,README.i18n.yaml,locale/*.json}` | 包骨架 + 双语 README + 8 语言 locale |
| `packages/bundle/rock-app/cordis.patch.yml` | 注册 `subagent-opencode`（providerName `opencode`）+ `preset-rock-opencode`（tool-subagent provider `opencode`） |
| `tsconfig.base.json` / `tsconfig.host.json` | 新增 package 的 paths / host aggregate 引用 |
| `scripts/product-package-policy.ts` / `scripts/gen-doc-graphs.ts` | 分类为 optional；加入 subagent provider 实现列表 |

## 4. 验证结果

- [x] 单元测试通过（24/24）
- [x] Lint / TypeCheck 通过（oxlint 0 错；`tsc -p tsconfig.host.json` 0 错）
- [x] `build:artifacts` + `build:check`（host aggregate）通过
- 验证说明：单测用 scripted `fetch` 模拟 opencode REST（无真实 server/key）；真实 server 的 discover+auth+create/prompt/poll 生命周期已在本机实测（模型因额度耗尽返回 `idle.outcome=failed`，验证了回执路径）。

## 5. 踩坑记录

- **schemastery 嵌套对象 Config 类型摩擦**：`model`/`permissions` 作为嵌套 `z.object` 进 `Config` 时，`z<Config>` 与 `.required()` 语义冲突（缺失时仍校验内层必填），且推断类型带 `| null`/`& Dict`。首版**从 Config 中移除 `model`/`permissions`**（仅保留扁平 `agent`），其 opencode 侧语义本就「需实测」，记入 README Known Limitations。
- **opencode 消息生命周期**：完成信号是 `idle` 消息（`outcome: succeeded|failed|interrupted`），`assistant` 消息只带 `finish`/`content`；消息列表顺序非严格时间序，故输出选择按「最新非空 assistant text」而非数组下标。
- **Basic 头固定用户名 `opencode`**：`base64("opencode:"+password)`，非空密码即可，无需服务端握手。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |
