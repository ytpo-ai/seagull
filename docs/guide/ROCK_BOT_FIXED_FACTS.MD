# Rock Bot 固定事实速查（免检索）

> 目的：把「一次性、确定、不再变」的事实固化下来，后续 bot 调试**直接读这里**，不再从项目里反复检索，省 token。
> 只放确定事实；代码结构细节见 `ROCK_BOT_FEATURE_MAP.MD`，排查方法论见 `ROCK_BOT_DEBUG_DIAGNOSIS.MD`。

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | ROCK_BOT_FIXED_FACTS |
| 文档类型 | 稳定项目知识（固定事实） |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-3ee1a1f9-4ef5-430c-86fd-6f438cbb1fd4 |
| 创建日期 | 2026-12-05 |
| 最后更新 | 2026-12-05 |

---

## 1. 项目结构（一次性确定，无需再探索）

- 本项目 = **seagull（云端后端） + rock（本地 connector）**，即「云端 agent bot + 本地外部执行器接入」模型。
- **seagull（根目录）**：Nest.js + MongoDB 云端后端。bot 相关只在：
  - `app/backend/apps/agents/`（云端 agent/bot 服务，含 `connectors/llm-proxy`）
  - `app/data/seed/skills/`（部署技能 seed）
  - `app/data/seed/teams/software-team/bot.json`（bot seed）
- **workspace/rock**：本地 connector，是 **DeepSeek Harness 的 fork**（独立 git 仓库）。
- **workspace/.rock**：connector 运行时数据（日志 / 状态 / 密钥）。
- 其他目录（`deploy/`、`docker-compose*`、`app/` 其余部分、`workspace/` 其余部分）在 bot 调试中**不需要了解**。

## 2. Rock 与 DSH 的区别（一次性确定，勿反复纠结）

- `workspace/rock` 是 **DeepSeek Harness（DSH）的 fork**，不是 DSH 本体。
- 运行时上下文里的 `/Users/van/Workspace/forks/deepseek-harness/` 是 **DSH 实现 checkout**（用于扩展 DSH 本身），**与本项目 bot 调试无关**，不要混淆。
- Rock 在 DSH 基础上新增两类包：
  - `packages/rock/*`：`cloud-llm-adapter`、`rock-llm-relay`、`rock-bot-manager`、`seagull-identity`、`rock-onboarding`、`rock-observability`、`rock-tasks` 等（Rock 专属）。
  - `packages/subagent/subagent-{codex,opencode,dsh-remote,dsh-sdk}`：委托外部执行器。
- 运行模型一句话：**bot →（绑定 toolType）→ 外部执行器**；LLM 请求「主请求直连云端 proxy(3100)，外部执行器请求走 loopback relay(4090)」。

## 3. 固定文件位置（直接读，不要搜）

| 类别 | 固定位置 |
|---|---|
| Rock 运行时日志 | `workspace/.rock/llm-adapter-logs.jsonl`（委托器出站）、`workspace/.rock/llm-relay-logs.jsonl`（relay 转发）、`workspace/.rock/events.jsonl`（事件缓冲） |
| Rock 运行时状态 | `workspace/.rock/{bindings,deployments,relay-key,connector-key,projects,tool-connections,tool-inventory}.json` |
| codex 本地配置 | `~/.codex/config.toml` |
| codex daemon | socket `~/.codex/app-server-control/app-server-control.sock`；日志 `~/.codex/logs_2.sqlite` |
| codex 线程错误详情 | `~/.codex/thread_history_1.sqlite` 表 `thread_turns`（列 `error_json`） |
| 部署技能 seed | `app/data/seed/skills/rock-config-{codex,dsh,opencode}.md` |
| bot seed | `app/data/seed/teams/software-team/bot.json` |

## 4. 固定排查入口（症状 → 先读哪个）

| 症状 | 先读（固定文件） |
|---|---|
| 委托器主请求报错 | `workspace/.rock/llm-adapter-logs.jsonl` |
| 外部执行器(codex)子智能体失败 | `~/.codex/thread_history_1.sqlite` 的 `thread_turns.error_json`（拿真实错误）+ `workspace/.rock/llm-relay-logs.jsonl`（看有没有请求到 relay） |
| relay 认证 / 路由 | `workspace/.rock/relay-key.json` + `~/.codex/config.toml` 的 `[model_providers.*]` |
| 部署 / 绑定状态 | `workspace/.rock/deployments.json` + `workspace/.rock/bindings.json` |

## 5. 关联文档

- `ROCK_BOT_FEATURE_MAP.MD` — 详细代码逻辑 + 分析路径。
- `ROCK_BOT_DEBUG_DIAGNOSIS.MD` — 排查方法论 + 复盘。
- `docs/technical/ROCK_CODEX_DAEMON_ACCESS.MD` — codex daemon socket 接入契约。
