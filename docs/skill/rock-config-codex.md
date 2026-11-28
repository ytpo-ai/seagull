---
name: rock-config-codex
description: 专属助理部署 bot 到 codex 执行器：动态获取 bot 的部署清单（不写死），写入 codex config.toml 的 model_providers 并重启 codex app-server daemon。
category: config
tags:
  - rock
  - assistant
  - connector
  - codex
  - config
metadata:
  author: opencode
  version: "0.1.0"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: medium
status: active
---

# codex 执行器：部署 bot（写 provider + 重启）

把 bot 部署到 codex = 在 `~/.codex/config.toml` 里加一个 `model_providers` 条目（base_url 指向 `rock-llm-relay` 的 `/v1/bots/{botId}`），把全局 `model`/`model_provider` 指向它，然后重启 codex app-server daemon。

## 1. 先取 bot 的部署清单（不要写死）

- 首选：任务 prompt 里已带的部署清单（UI 触发部署时，后端会塞进 prompt）。
- 回退：Rock 的 `rockBotManager.getLlmProxy(botId)`。

| 字段 | 取自 | 用途 |
|---|---|---|
| `agentBotId` | checklist.botId | `/v1/bots/{agentBotId}` |
| `botName` | bot 显示名 | provider `name` |
| `providerId` | `rock-{agentBotId}` | `model_provider` |
| `baseUrl` | `http://127.0.0.1:4090/v1/bots/{agentBotId}` | `base_url` |
| `apiKey` | checklist.apiKey（relay key） | 写进环境变量 |
| `wireProtocol` | checklist.wireProtocol | `wire_api` 取值（见下） |
| `modelId` | checklist.modelId | 全局 `model` |
| `modelName` | `{modelId}/{botName}` | 展示名 |
| `mcp` | checklist.mcp（**仅 `deployMcp=true` 时存在**） | MCP server 配置：`{ mcpUrl, mcpApiKey }`；缺省=不部署 MCP |

取不到清单就停下报错。

## 2. 写 codex 配置

文件：`~/.codex/config.toml`（`$CODEX_HOME` 优先）。追加：

```toml
model = "{modelId}"
model_provider = "{providerId}"

[model_providers.{providerId}]
name = "Rock/{botName}"
base_url = "{baseUrl}"
env_key = "{API_KEY_ENV}"
wire_api = "{wireApi}"
```

- `API_KEY_ENV` = `ROCK_` + 大写 `agentBotId` + `_API_KEY`；relay key 写进同名环境变量。
- **`wire_api` 由 `checklist.wireProtocol` 映射**：`openai-responses` → `responses`；`chat-completions` → `chat`；`anthropic-messages` → codex 不支持，停下报错并提示用户改选 `responses`。
- 统一命名：provider `name` = `Rock/{botName}`。

## 2b. 写 MCP server 配置（仅 deployMcp=true）

**仅当清单含 `mcp` 字段（`deployMcp=true`）时执行**；否则跳过本节，直接进入重启。

在同一个 `config.toml` 追加 `[mcp_servers.<name>]` 表：

```toml
[mcp_servers.seagull-{agentBotId}]
url = "{mcpUrl}"
http_headers = { Authorization = "Bearer {mcpApiKey}" }
```

- `{agentBotId}` = checklist.botId；`{mcpUrl}` = checklist.mcp.mcpUrl；`{mcpApiKey}` = checklist.mcp.mcpApiKey。
- codex remote MCP 用 `url` + `http_headers`（字面 header，bot key 明文落盘）；若确认 codex 版本支持 `env_http_headers` / `bearer_token_env_var`，可改 env 引用（变量名 `ROCK_<AGENTBOTID 大写>_MCP_KEY`，key 写进该环境变量）。

## 3. 重启 codex daemon

```sh
# 确保 relay key 在当前 shell（daemon 会继承该环境）
export {API_KEY_ENV}="{apiKey}"
codex app-server daemon restart
```

- 检查 daemon 起来：`ls -l ~/.codex/app-server-control/app-server-control.sock`；`codex app-server daemon version`。
- **注意**：codex 的 `model`/`model_provider` 是全局的，一个 `CODEX_HOME` 只能指向一个 bot；多 bot 需 per-bot `CODEX_HOME`（后续）。

## 4. 健康检查

1. relay 在听：`lsof -nP -iTCP:4090 -sTCP:LISTEN`。
2. relay 冒烟：`curl` 打 `http://127.0.0.1:4090/v1/bots/{agentBotId}{pathSuffix}`（`Authorization: Bearer {apiKey}`），非 401/404 即通；`pathSuffix` = `responses` 时 `/responses`、`chat` 时 `/chat/completions`。
3. socket 存在 + daemon 版本可查。

## 5. 回报格式

```
{"ok": true/false, "summary": "<一句话结论>", "diagnostic": "<失败原因或下一步，成功时省略>"}
```

通过时说明「清单已取 + provider 已写入 +（deployMcp=true 时）MCP server 已写入 + daemon 已重启」；失败时说明卡在取清单 / 写 toml / 重启哪一步、根因。
