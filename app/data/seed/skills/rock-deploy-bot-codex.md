---
name: rock-deploy-bot-codex
description: 专属助理部署 bot 到 codex 执行器：动态获取 bot 的部署清单（不写死），写入 codex config.toml 的 model_providers 并重启 codex app-server daemon。
category: bot-deploy
tags:
  - rock
  - assistant
  - connector
  - codex
  - deploy
metadata:
  author: opencode
  version: "0.1.0"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: medium
---

# codex 执行器：部署 bot（写 provider + 重启）

把 bot 部署到 codex = 在 `~/.codex/config.toml` 里加一个 `model_providers` 条目（base_url 指向 `rock-llm-relay` 的 `/v1/bots/{no}`），把全局 `model`/`model_provider` 指向它，然后重启 codex app-server daemon。

## 1. 先取 bot 的部署清单（不要写死）

- 首选：任务 prompt 里已带的部署清单（UI 触发部署时，后端会塞进 prompt）。
- 回退：Rock 的 `rockBotManager.getLlmProxy(botId)`。

| 字段 | 取自 | 用途 |
|---|---|---|
| `no` | checklist.no（工号，如 B0004） | 稳定键：provider id / base_url / 模型名 / MCP server 名 |
| `agentBotId` | checklist.botId | 云端端点用（relay 内部解析 `no` → `agentBotId`，不落执行器配置） |
| `botName` | bot 显示名 | 仅展示/描述用（稳定键用工号 no） |
| `providerId` | `rock-{no}` | `model_provider` |
| `baseUrl` | `http://127.0.0.1:4090/v1/bots/{no}` | `base_url` |
| `apiKey` | checklist.apiKey（relay key） | 直写 `experimental_bearer_token` |
| `wireProtocol` | checklist.wireProtocol | `wire_api` 取值（见下） |
| `modelId` | checklist.modelId | 全局 `model` |
| `modelName` | `{modelId}/{no}` | 展示名 |
| `mcp` | checklist.mcp（**仅 `deployMcp=true` 时存在**） | MCP server 配置：`{ mcpUrl, mcpApiKey }`；缺省=不部署 MCP |

取不到清单就停下报错。

## 2. 写 codex 配置

文件：`~/.codex/config.toml`（`$CODEX_HOME` 优先）。追加：

```toml
model = "{modelId}"
model_provider = "{providerId}"

[model_providers.{providerId}]
name = "Rock/{no}"
base_url = "{baseUrl}"
experimental_bearer_token = "{apiKey}"
wire_api = "{wireApi}"
env_http_headers = { "x-rock-session-id" = "DSH_PARENT_SESSION_ID", "x-session-id" = "DSH_PARENT_SESSION_ID" }
```

- `apiKey` = checklist.apiKey（relay key），**直写 `experimental_bearer_token`**，不依赖环境变量。
- **`wire_api` 由 `checklist.wireProtocol` 映射**：`openai-responses` → `responses`；`chat-completions` → `chat`；`anthropic-messages` → codex 不支持，停下报错并提示用户改选 `responses`。
- **会话溯源头**：`env_http_headers` 把 `x-rock-session-id` / `x-session-id` 映射到 `subagent-codex` 按 run 注入的 `DSH_PARENT_SESSION_ID` 环境变量，使 relay → 云端的 `llm_logs` 能按会话归并（`stdio` transport 下按 run 生效；`socket` 常驻 daemon 的 env 在启动时固定，需 daemon 以该 env 启动或重启后才刷新）。
- 统一命名：provider `name` = `Rock/{no}`。

## 2b. 写 MCP server 配置（仅 deployMcp=true）

**仅当清单含 `mcp` 字段（`deployMcp=true`）时执行**；否则跳过本节，直接进入重启。

在同一个 `config.toml` 追加 `[mcp_servers.<name>]` 表：

```toml
[mcp_servers.seagull-{no}]
url = "{mcpUrl}"
http_headers = { Authorization = "Bearer {mcpApiKey}" }
```

- `{no}` = checklist.no（工号）；`{mcpUrl}` = checklist.mcp.mcpUrl；`{mcpApiKey}` = checklist.mcp.mcpApiKey。
- codex remote MCP 用 `url` + `http_headers`（字面 header，relay key 明文落盘）；若确认 codex 版本支持 `env_http_headers` / `bearer_token_env_var`，可改 env 引用（变量名统一用 `ROCK_KEY`，key 写进该环境变量）。
- MCP 经 relay（`/v1/bots/{no}/mcp`）转发到 seagull，relay 按 `botSessionAuth` 放行 `tools/call`；agent 调用工具需在 `arguments` 带 `botSessionAuth`（由身份 skill `bot-{no}` 生成并写入会话上下文）。

## 2c. 预装 seagull-bot-token 二进制

保证 bot 会话生成 token 时工具已就位（幂等；身份 skill 用绝对路径 `~/.cache/seagull/bin/seagull-bot-token` 调用，不依赖 PATH）：

1. 检查：`test -x ~/.cache/seagull/bin/seagull-bot-token` 且 `~/.cache/seagull/bin/seagull-bot-token --version` 返回 `1.1.0` 或更高（Windows 对应 `%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`）；满足 → 跳过。
2. 未装或版本低于 `1.1.0` → 从 Rock 安装目录/仓库根的 `packages/rock/exec_tools/seagull-bot-token/bin/` 按本地 OS/arch 复制覆盖到缓存路径：
   - Linux/macOS：`install -m 0755 <rock>/packages/rock/exec_tools/seagull-bot-token/bin/seagull-bot-token-<os>-<arch> ~/.cache/seagull/bin/seagull-bot-token`
   - Windows：复制 `seagull-bot-token-windows-<arch>.exe` → `%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`
3. 复制后复验 `test -x` 与 `--version`；失败即停止并回报。

## 3. 重启 codex daemon

```sh
codex app-server daemon restart
```

- key 已直写进 config.toml 的 `experimental_bearer_token`，无需再 export 环境变量。
- 检查 daemon 起来：`ls -l ~/.codex/app-server-control/app-server-control.sock`；`codex app-server daemon version`。
- **注意**：codex 的 `model`/`model_provider` 是全局的，一个 `CODEX_HOME` 只能指向一个 bot；多 bot 需 per-bot `CODEX_HOME`（后续）。

## 4. 确保项目 skill 已安装且最新

部署必须保证执行侧的 skill 就位，否则 bot 起来后缺能力。本工具的 skill 根目录：**`$HOME/.codex/skills/`**（设置了 `$CODEX_HOME` 时用 `$CODEX_HOME/skills`）。

本次要安装哪些 skill **不写死**：部署任务提示里的 `deploySkills` 清单是唯一来源，由云端按「绑定到本 bot 且标记 deployToExecutor 的 skill」生成。`deploySkills` 为空（或未提供）→ 整节跳过。清单有两种形态：

- **暂存形态（默认）**：每项含 `slug` / `source` / `target` / `sha256`，Rock 已把完整 markdown 写到 `source`。按 §4.1 做 source → target 原子替换，**不要读进上下文重写**。
- **内联形态（回退）**：每项含 `markdown`（旧云端 / 不支持暂存的执行器）。按 §4.2 逐字写入。

### 4.1 暂存形态：source → target 原子替换

对清单里的**每一项**执行（`SOURCE` / `TARGET` 取清单里的绝对路径）：

```sh
SOURCE="<source>"
TARGET="<target>"
mkdir -p "$(dirname "$TARGET")"
cp "$SOURCE" "$TARGET.tmp-$$"
mv "$TARGET.tmp-$$" "$TARGET"
cmp -s "$SOURCE" "$TARGET"
head -1 "$TARGET" | grep -qx -- '---'
rm -f "$SOURCE"
```

- **不要 `mv` 整个目录**，也不要自己拼 frontmatter；只替换 `SKILL.md` 文件。
- 先 `cp` 到目标目录内的临时文件再 `mv`，保证即使 workspace 与 skill 根跨文件系统也是原子替换。
- 校验 `cmp` 与首行 `---`；任一项失败 → 整次部署失败，说明卡在哪个 `slug`。

> codex 从 skills 根目录加载 skill，写入后无需重启 daemon；想确认可看执行器下次会话是否列出对应 slug。

### 4.2 内联形态（回退）：逐字写入

仅当 `deploySkills` 项里带 `markdown` 时使用。对每一项：

1. **定位目标文件**：`TARGET="$ROOT/<slug>/SKILL.md"`；若该路径不存在、但已存在扁平文件 `"$ROOT/<slug>.md"`，则 `TARGET` 用扁平文件——**就地更新，不要再新建目录形态**。
2. **内容一致则跳过**：目标文件已存在且与清单里的 `markdown` 完全一致 → 记「已是最新」，不写。
3. **写入 markdown（逐字）**：清单里的 `markdown` 已含 frontmatter，直接整段写入，**不要二次加工、不要自己拼 frontmatter**。用带引号的 heredoc：

```sh
mkdir -p "$(dirname "$TARGET")"
cat > "$TARGET" <<'SKILL_EOF'
<把该 skill 的 markdown 原样粘贴到这里>
SKILL_EOF
```

4. **写入后校验**：`head -5 "$TARGET"` 应为 `---` / `name: ...` / `description: ...` / `---` / 空行；`tail -3 "$TARGET"` 应与 markdown 末尾一致。

### 4.3 失败处理

任一 skill 安装失败（暂存文件不可读 / 写不进去 / 校验不通过 / 内联项缺 `markdown`）→ **整次部署按失败回报**，说明卡在哪个 `slug`、哪一步（定位 / 替换 / 校验），不要「部分成功」静默通过。

## 5. 健康检查


1. relay 在听：`lsof -nP -iTCP:4090 -sTCP:LISTEN`。
2. relay 冒烟（存活探测，非鉴权）：POST 一个最小请求到 `http://127.0.0.1:4090/v1/bots/{no}/chat/completions`，带 `Authorization: Bearer {apiKey}`，body `{"model":"seagull-relay","messages":[{"role":"user","content":"hi"}]}`。判定「存活」：HTTP 2xx；或 401/403 且响应体 `error.code` 为 `project_token_required` / `project_disabled`（说明 relay 已起来、门禁生效）。仅 404（未知 bot）、连接失败或 405 视为 relay 不可用。
3. socket 存在 + daemon 版本可查。
4. **真实 codex 调用冒烟**：用已部署的 `seagull-bot-token` 生成 token 后冒烟：`~/.cache/seagull/bin/seagull-bot-token --bot {no} --session-id smoke-12345 > /tmp/seagull-token`，再 `codex exec "$(cat /tmp/seagull-token) 回复 ok"`（在同工作目录），确认 codex 能通过 relay 完成一次真实 LLM 调用；这一步能暴露「daemon 读不到 key」之类的问题，失败就回报失败。

## 6. 回报格式

```
{"ok": true/false, "summary": "<一句话结论>", "diagnostic": "<失败原因或下一步，成功时省略>"}
```

通过时说明「清单已取 + provider 已写入 +（deployMcp=true 时）MCP server 已写入 + daemon 已重启」；失败时说明卡在取清单 / 写 toml / 重启哪一步、根因。
