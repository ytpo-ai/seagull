# Rock Bot 调试失败排查指南（含一次完整复盘）

> 本文是「规范/指南」类文档，沉淀一次 Rock bot 子智能体(codex)调试失败的完整排查过程。
> 用 ⭐ 标注过程中**最有效的分析点**，用 ❌ 标注**无效 / 低效操作**，供后续同类问题复用。
> 它不是现状快照，而是排查方法 + 经验教训；代码细节以实际代码为准。

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | ROCK_BOT_DEBUG_DIAGNOSIS |
| 文档类型 | 规范/指南 |
| 所属项目 | Rock（孵化项目；跨 seagull 后端 + rock 仓库） |
| Agent Name | dsh |
| Agent Session | session-3ee1a1f9-4ef5-430c-86fd-6f438cbb1fd4 |
| 创建日期 | 2026-12-05 |
| 最后更新 | 2026-12-05 |

---

## 1. 适用范围

当遇到以下一类问题时，本文提供可复用的排查思路：

- Rock bot 绑定 codex / opencode / dsh 后端，**部署成功**，但**点击「调试」后子智能体执行失败**。
- 更一般地：**「模型 / 子智能体的请求到底有没有发出去、卡在哪一层」** 的跨进程定位。

问题涉及三层，每层都有各自的运行时数据：

| 层 | 关键产物 | 排查入口 |
|---|---|---|
| DSH/Rock 运行时 | cloud-llm-adapter、subagent-codex、rock-llm-relay | `workspace/.rock/*.jsonl`（出站/转发日志） |
| codex 本地执行器 | app-server daemon、config.toml、thread SQLite | `~/.codex/` |
| Seagull 后端 | 部署技能 seed、gateway | `app/data/seed/skills/` |

---

## 2. 排查主线（时间线 + ⭐/❌ 标记）

### 步骤 0：先确认用户「真正关心的失败」是什么（⭐ 关键，本次做晚了）

- 本次一开始只追到日志里第一条错误 `relay route requires an agent-bot id`（其实是**会话标题生成**的噪声），
  误以为这就是用户要修的主问题，并花大量时间规划标题修复。
- 用户后来澄清：**真正关心的是「调试过程中子智能体执行失败」**。
- ⭐ 规则：**动手前先问清「界面实际看到什么报错 / 最关心哪个失败」**，再决定追哪条链路。
- ❌ 教训：一开始没做这一步，追错了方向。

### 步骤 1：读运行时日志，用 session id 精确锁定错误（⭐ 有效）

- 直接 `grep` session id（如 `bot-test-d6b42240-...`）到对应 JSONL 日志，而不是全树搜索。
- 日志文件定位：`workspace/.rock/llm-adapter-logs.jsonl`（cloud-llm-adapter 出站）、
  `llm-relay-logs.jsonl`（loopback relay 转发）。
- ⭐ 规则：**先读日志、用 session id 精确定位**，别靠猜。

### 步骤 2：用「请求是否到达下游」二分定位（⭐ 最重要）

- 关键观察：调试期间 `llm-relay-logs.jsonl` **0 条新记录**（最后一条停在部署冒烟时刻）。
- 结论：codex 在**发出 LLM 请求之前**就失败了，问题在 codex 侧，而不是 relay / 云端。
- ⭐ 规则：**对比「上游出站日志」与「下游入站日志」，缺一条就能把范围砍一半**。

### 步骤 3：查持久化错误详情，而不是只查 stdout（⭐ 决定性）

- ❌ 低效：直接 `sqlite3 thread_history_1.sqlite` 报 `unable to open database file`（被 daemon 锁）。
- ⭐ 有效：**先 `cp` 到 `/tmp` 再打开**，查 `thread_turns.error_json`，拿到决定性证据：
  ```json
  {"message":"Missing environment variable: `DEEPSEEK_API_KEY`.","codexErrorInfo":"other", ...}
  ```
- ⭐ 规则：**锁定文件先 copy 再读**；持久化错误字段（`error_json`）比 stdout 日志更直接、更完整。

### 步骤 4：查配置「引用了什么 vs 实际有没有提供」（⭐ 有效）

- `~/.codex/config.toml`：`env_key = "ROCK_..._API_KEY"`（引用**环境变量**）。
- `workspace/.rock/relay-key.json`：真实 key `sk-rock-82de...` 只在这里，**没落进任何 shell profile / .env**。
- 结合步骤 3 的 `Missing environment variable`，根因闭环：**daemon 进程读不到这个 env 变量**。
- ⭐ 规则：配置类问题，看「**引用了什么**」和「**实际有没有提供**」是否对得上。

### 步骤 5：验证「成功」是不是真成功（⭐ 有效）

- 读部署技能 `app/data/seed/skills/rock-deploy-bot-codex.md`：健康检查第 4 步是 `curl` 打 relay（**内联 key**），
  不是真实 codex 调用。
- ⭐ 结论：所谓「部署成功」是**假阳性**——curl 通 ≠ codex 能跑通。
- ⭐ 规则：**质疑一切「成功」**；health check / 冒烟是否覆盖了真实调用路径。

### 顺带发现（次要 bug）

- `subagent-codex` 的失败解析只读 `codexErrorInfo` 分类、**丢掉了 `error.message`**，
  所以真实错误 `Missing environment variable: ...` 没透传出来，只剩难定位的 `product-error`。
- 这也是本次排查费劲的原因之一；已顺带修复诊断透传。

---

## 3. 最重要的分析点（⭐ 汇总）

1. **二分定位「请求到没到下游」**：relay 0 请求 → 问题在 codex 侧，而非 relay/云端。
2. **查持久化错误详情**：`thread_turns.error_json` 直接给出 `Missing environment variable`，一步到位。
3. **配置引用 vs 实际提供**：`env_key` 引用 + 实际没落盘 → 根因。
4. **质疑「成功」**：部署冒烟是 `curl` 不是 codex，成功是假的。
5. **理解错误分类映射**：`codexErrorInfo: "other"` → `product-error`，理解映射才能顺藤摸瓜。

### 本次被排除的假设（假设-验证过程）

| 假设 | 结果 |
|---|---|
| 「标题生成 relay 缺 agentId」是主问题 | ❌ 排除：是噪声，用户真正关心的是子智能体失败 |
| codex daemon 用旧配置（未指向 relay） | ❌ 排除：daemon 日志显示已用 relay 配置 |
| 「Unknown model kimi-k3」导致失败 | ❌ 排除：只是 WARN（fallback metadata），非致命 |
| codex daemon 缺 relay key 环境变量 | ✅ 确认：`error_json` = `Missing environment variable` |

---

## 4. 无效 / 低效操作（❌ 复盘）

1. ❌ **没先查文档**：违反 AGENTS.md「先查 `docs/guide/` + `docs/technical/` + `docs/feature/`（及 plan）再扫代码」。
   直接扫源码重推架构（`daemon.ts` / `wire.ts` / `adapter.ts` / `service.ts`），
   而 `docs/technical/ROCK_CODEX_DAEMON_ACCESS.MD` 早已写清 codex daemon socket 传输、
   relay `base_url` 指向 `4090`、`transport:socket` + `ensureDaemon:false` 等契约。
2. ❌ **追错方向**：把「标题生成 relay 缺 agentId」当成主问题，深度规划了标题修复
   （通读 855 行 session-title、session-title-llm），实际是噪声。
3. ❌ **全树 grep**：`grep -rl "架构师" .`、`grep -rl "6b0eae..." .` 扫了 node_modules/.git，又慢又吵，还进了后台 job。
4. ❌ **通读大文件**：855 行 session-title、整段 daemon.ts / wire.ts，其实只需求证几处。
5. ❌ **反复推 messageCount=1 vs 3 的时序**：对定位根因没有帮助，纯消耗时间。
6. ❌ **反复 `ps eww` 读 daemon 环境**：沙箱 `Operation not permitted`，应早点放弃换别的路径。
7. ❌ **`logs_2.sqlite` 大范围关键词搜索**：输出巨大噪声（websocket / remote-control 刷屏），反复过滤。
8. ❌ **直接打开被锁 SQLite**：`unable to open database file`，应先 `cp` 到 `/tmp` 再读。

---

## 5. 可复用规则（下次直接照做）

1. **先查文档再扫代码**：按 AGENTS.md 先查 `docs/guide/` + `docs/technical/` + `docs/feature/`（及 `docs/plan/`），
   现有文档已覆盖的架构/契约直接复用，不要从源码重推（本次 `ROCK_CODEX_DAEMON_ACCESS.MD` 就是现成的）。
2. 先让用户说清「**实际看到的报错**」和「**最关心的现象**」，再决定追哪条链路。
3. 先读运行时日志（JSONL / SQLite），用 **session id** 精确定位，不要全树 grep。
4. 用「**上游出站 vs 下游入站**」二分：缺一条就砍一半范围。
5. 锁定文件（SQLite 等）**先 `cp` 再读**；优先查 `error_json` 这类持久化错误字段。
6. 配置类问题看「**引用了什么 vs 实际有没有提供**」。
7. 验证「**成功**」是否真成功：`curl` / health check ≠ 真实调用。
8. 沙箱 block 的操作不要反复重试；大输出先**限范围再过滤**。
9. 诊断代码若只透传「分类」而丢弃「原始 message」，应顺手补齐透传，避免下次再绕远路。

---

## 附录 A：本 session 逐步操作记录（含作用评估）

> 作用标记：⭐⭐ 决定性证据 · ⭐ 关键有效 · 有用 · ⚠️ 部分有效/红鲱鱼 · ❌ 无效/低效 · — 中性上下文

### P1 · 定位错误

| 步骤 | 动作 | 命令或工具执行 | 结果 | 对实际解决问题的作用 |
|---|---|---|---|---|
| 1 | 了解项目结构 | `pwd; ls -la; ls -la workspace/rock` | 确认 seagull 根 + `workspace/rock`（DSH fork 独立仓库） | — 基础上下文 |
| 2 | 全树搜 session id | `grep -rl "bot-test-d6b42240" .`（转后台 job） | 只命中 `llm-adapter-logs.jsonl`，且慢、扫了 node_modules/.git | ❌ 低效（应直接进 `.rock`） |
| 3 | 查看 `.rock` 运行时目录 | `ls -la workspace/.rock` | 发现 `llm-adapter-logs.jsonl` / `llm-relay-logs.jsonl` / `deployments.json` / `bindings.json` | ⭐ 关键（锁定日志与状态位置） |
| 4 | 读该 session 的 adapter 日志 | `grep "bot-test-d6b42240" llm-adapter-logs.jsonl` | 第一条请求失败 `relay route requires an agent-bot id`（messageCount=1、无 agentId），后续带 agentId 成功 | ⭐ 锁定错误 |
| 5 | 定位错误源码 | `grep -rn "relay route requires" packages/rock` | 定位 `cloud-llm-adapter/src/adapter.ts:512` | 有用 |
| 6 | 读 relay 校验逻辑 | `read adapter.ts` | relay 路由 `agentId` 缺失即抛 `INVALID_REQUEST` | 有用 |

### P2 · 追「标题生成」——红鲱鱼

| 步骤 | 动作 | 命令或工具执行 | 结果 | 对实际解决问题的作用 |
|---|---|---|---|---|
| 7 | 追第一条失败请求来源 | `grep/read session-title*`（session-title / -llm / -first-prompt-llm） | 确认失败请求是「会话标题生成」，它继承 agent route 但不盖 agentId | ⚠️ 找到的只是噪声，非用户真正问题 |
| 8 | 读调试入口 | `read rock-bot-manager/src/index.ts`（testBot/launchTest/resolveDebugBot） | 弄清 `resolveDebugBot` local/cloud 分支的 `agentOptions` 组装 | 有用（后续理解 agentId 来源） |
| 9 | 读 Rock 组合配置 | `read packages/bundle/rock-app/cordis.patch.yml` | 弄清 `subagent-codex transport:socket`、`llm-relay` 端口 4090、各 thin-relay preset | 有用 |
| 10 | 读 codex 委托实现 | `read subagent-codex/src/{index,daemon,wire}.ts` | 弄清 socket 连 daemon、`ensureDaemon:false`、`startThread(ephemeral:false)` | 有用（后面关键） |
| 11 | 询问用户 fix 范围 | `ask_user_question`（fix 文档 / 范围） | 用户 skip，未澄清真实关切 | ❌ 方向未对齐，白问一次 |

### P3 · 转向「子智能体执行失败」

| 步骤 | 动作 | 命令或工具执行 | 结果 | 对实际解决问题的作用 |
|---|---|---|---|---|
| 12 | 定位失败分类代码 | `grep -rn "product-error\|Product subagent failure"` | 定位 `subagent-codex/src/wire.ts#failureInfo` | 有用 |
| 13 | 读 codex 错误分类 | `read wire.ts`（failureInfo/runTurn） | 弄清 `codexErrorInfo:"other"` → `product-error` | ⭐ 理解错误映射 |
| 14 | 确认 relay 0 请求 | `grep bot-test llm-relay-logs.jsonl` + 时间窗查询 | 调试期间 relay **0 条** → codex 在发请求前就失败 | ⭐⭐ 二分定位（问题在 codex 侧） |
| 15 | 读 codex 配置 | `cat ~/.codex/config.toml` | `env_key = "ROCK_..._API_KEY"`（引用环境变量，非直写 key） | ⭐ 关键 |
| 16 | 对比配置备份 | `cat config.toml.bak.*` | 历史 deepseek 配置 → 确认 relay 配置是新写的 | 有用 |
| 17 | 查 codex daemon 日志 | `python3 sqlite3 logs_2.sqlite` | `Unknown model kimi-k3`（WARN）+ 确认 session 用 relay 配置（base_url 4090） | 有用（排除「旧配置」假设） |
| 18 | 直接打开线程历史库 | `sqlite3 thread_history_1.sqlite` | `unable to open database file`（被 daemon 锁） | ❌ 低效 |
| 19 | copy 后再打开 | `cp thread_history_1.sqlite /tmp; sqlite3 /tmp/...` | 成功读到 `thread_turns` / `thread_items` 表 | ⭐ 关键 |
| 20 | 读持久化错误详情 | 查 `thread_turns.error_json` | `{"message":"Missing environment variable: DEEPSEEK_API_KEY","codexErrorInfo":"other"}` | ⭐⭐ 决定性证据 |
| 21 | 确认 key 没落盘 | `grep -rn "sk-rock-82de..." ~/.zshrc ~/.config ...` | key 只在 `relay-key.json` / opencode.json，未进任何 shell profile | ⭐ 关键（根因闭环） |
| 22 | 读部署技能 | `read app/data/seed/skills/rock-deploy-bot-codex.md` | 健康检查是 `curl`（内联 key，假阳性）；`export`+`daemon restart` 无法把 key 传给常驻 daemon | ⭐⭐ 定位根因 |
| 23 | 尝试读 daemon 环境 | `ps eww -p <pid>` | 沙箱 `Operation not permitted` | ❌ 低效（应早放弃） |
