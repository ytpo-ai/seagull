---
name: rock-config-opencode
description: 专属助理部署 bot 到 opencode 执行器：动态获取 bot 的部署清单（不写死），写入 opencode 的 provider + agent 配置并重启 opencode。
category: config
tags:
  - rock
  - assistant
  - connector
  - opencode
  - config
metadata:
  author: opencode
  version: "0.2.0"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: medium
status: active
---

# opencode 执行器：部署 bot（写 provider + agent + 重启）

把 bot 部署到 opencode = 在 opencode 全局配置里加一个 provider（指向 `rock-llm-relay` 的 `/v1/bots/{botId}`）+ 一个 agent（model 指向该 provider），然后重启 opencode。

## 1. 先取 bot 的部署清单（不要写死）

**不要硬编码任何 bot 值**。部署时先拿到该 bot 的「LLM 代理清单」（checklist）：

- 首选：任务 prompt 里已带的部署清单（UI 触发部署时，后端会把清单塞进 prompt）。
- 回退：Rock 的 `rockBotManager.getLlmProxy(botId)`（bot 管理页「LLM 代理」抽屉同源）。

清单字段（部署配置的唯一来源）：

| 字段 | 取自 | 用途 |
|---|---|---|
| `agentBotId` | checklist.botId / bot.id | URL 的 `/v1/bots/{agentBotId}` |
| `botName` | bot 显示名 | provider 名称、模型名 |
| `providerId` | checklist.providerId（= `rock-{agentBotId}`） | provider 的 key |
| `baseUrl` | checklist.baseUrl（= `http://127.0.0.1:4090/v1/bots/{agentBotId}`） | provider 的 baseURL |
| `apiKey` | checklist.apiKey（relay key） | provider 的 apiKey |
| `wireProtocol` | checklist.wireProtocol | provider 的 `npm` 包取值（见下） |
| `modelId` | checklist.modelId（bot 绑定模型） | 模型 id |
| `modelName` | checklist.modelName（= `{modelId}/{botName}`） | 模型显示名 |
| `mcp` | checklist.mcp（**仅 `deployMcp=true` 时存在**） | MCP server 配置：`{ mcpUrl, mcpApiKey }`；缺省=不部署 MCP |

取不到清单就停下来报错，不要猜值。

## 2. 写 provider + agent 配置

文件：`~/.config/opencode/opencode.json`（全局）。追加时保持 JSON 合法。

在 `provider` 键下追加 provider：

```jsonc
"{providerId}": {
  "name": "Rock/{botName}",
  "npm": "{npmPackage}",
  "options": {
    "baseURL": "{baseUrl}",
    "apiKey": "{apiKey}"
  },
  "models": {
    "{modelId}": {
      "name": "{modelName}",
      "capabilities": { "tools": true, "input": ["text"], "output": ["text"] }
    }
  }
}
```

在 `agents` 键下追加 agent（有则改名，无则新建）：

```jsonc
"agents": {
  "{providerId}": {
    "description": "{botName} 认领 bot，经 rock-llm-relay 走 Seagull",
    "mode": "subagent",
    "model": "{providerId}/{modelId}"
  }
}
```

- 统一命名：provider `name` = `Rock/{botName}`，模型 `name` = `{modelId}/{botName}`；会话选择器显示 `Rock/{botName} / {modelId}/{botName}`。
- **`npm` 包由 `checklist.wireProtocol` 映射**：`chat-completions` → `@ai-sdk/openai-compatible`；`openai-responses` → `@ai-sdk/openai`；`anthropic-messages` → `@ai-sdk/anthropic`。注意 opencode 没有 `api` 字段，协议由 `npm` 包隐式决定；且 provider 级 `npm` 只有在同 provider 下也配置 `models` 才生效。
- agent 的 `model` 是 `{providerId}/{modelId}`（provider id / model id，不是显示名）。

## 2b. 写 MCP server 配置（仅 deployMcp=true）

**仅当清单含 `mcp` 字段（`deployMcp=true`）时执行**；否则跳过本节，直接进入重启。

在同一个 `opencode.json` 顶层追加 `mcp` 键（与 `provider`/`agents` 平级）：

```jsonc
"mcp": {
  "seagull-{agentBotId}": {
    "type": "remote",
    "url": "{mcpUrl}",
    "headers": { "Authorization": "Bearer {mcpApiKey}" }
  }
}
```

- `{agentBotId}` = checklist.botId；`{mcpUrl}` = checklist.mcp.mcpUrl；`{mcpApiKey}` = checklist.mcp.mcpApiKey。
- opencode 无官方 env 引用机制时，bot key 明文落进 `opencode.json`（风险已提示）；若确认支持 `{env:VAR}` 插值，可改 `"Authorization": "Bearer {env:ROCK_<AGENTBOTID 大写>_MCP_KEY}"` 并把 key 写进该环境变量。

## 3. 重启 opencode

opencode v2 是「桌面应用 + 本地常驻 server」。改配置后要**重启桌面应用**（会连带重启它的 `opencode-cli serve`），并用发现文件 `~/.local/state/opencode/service.json`（含 `pid` / `url` / `password`）确认结果。

```sh
# 1) 记录旧 pid（用于判断是否真的换了进程）
oldPid=$(node -e "try{console.log(JSON.parse(require('fs').readFileSync(process.env.HOME+'/.local/state/opencode/service.json','utf8')).pid||'')}catch(e){}")

# 2) 优雅退出桌面应用（连带停 cli server），再重开
osascript -e 'quit app "OpenCode"' 2>/dev/null || true
sleep 3
open -a OpenCode

# 3) 等发现文件被重写且 url 可达（最多约 20s）
for i in $(seq 1 20); do
  url=$(node -e "try{console.log(JSON.parse(require('fs').readFileSync(process.env.HOME+'/.local/state/opencode/service.json','utf8')).url||'')}catch(e){}" 2>/dev/null)
  newPid=$(node -e "try{console.log(JSON.parse(require('fs').readFileSync(process.env.HOME+'/.local/state/opencode/service.json','utf8')).pid||'')}catch(e){}" 2>/dev/null)
  if [ -n "$url" ] && curl -s -o /dev/null --max-time 2 "$url/"; then
    echo "ready pid=$newPid url=$url"; break
  fi
  sleep 1
done
```

- **成功判据**：`service.json` 的 `pid` 变化 / `url` 可达。
- **不要**用 `pkill` / `killall` / `sudo` / `launchctl` 硬杀或提权——沙箱下这些可能抛结构化错误，工具层会显示成 `Error: [object Object]`，且会掩盖真实失败原因。
- 若应用没拉起 server，再 `open -a OpenCode` 等一轮；仍不行就报「opencode server 未启动」，让用户手动打开桌面应用。

## 4. 确保项目 skill 已安装且最新

部署必须保证执行侧的 skill 就位，否则 bot 起来后缺能力。本工具的 skill 根目录：**`$HOME/.config/opencode/skill/`**（若该目录不存在但 `~/.config/opencode/skills/` 存在，以实际存在的那个为准）。

需要保证的 slug：`seagull-bot-rd-worker`。

### 4.1 取云端正文

调 `skill_get(slug="seagull-bot-rd-worker")`，取返回的 `content`（正文，不含 frontmatter）。取不到（报错 / 403）→ 整次部署按失败回报，不要跳过。

### 4.2 定位目标文件

```sh
SLUG=seagull-bot-rd-worker
ROOT="$HOME/.config/opencode/skill"
[ -d "$ROOT" ] || [ ! -d "$HOME/.config/opencode/skills" ] || ROOT="$HOME/.config/opencode/skills"
TARGET="$ROOT/$SLUG/SKILL.md"
if [ ! -f "$TARGET" ] && [ -f "$ROOT/$SLUG.md" ]; then TARGET="$ROOT/$SLUG.md"; fi
```

### 4.3 比对：不一致才写

把 4.1 的正文**逐字**写成临时文件（用带引号的 heredoc，避免 `$`、反引号被 shell 展开）：

```sh
cat > /tmp/$SLUG-cloud.md <<'SKILL_EOF'
<把 skill_get 返回的 content 原样粘贴到这里>
SKILL_EOF
```

剥掉已装文件的 frontmatter 后比较：

```sh
node -e 'const fs=require("fs");const t=fs.readFileSync(process.argv[1],"utf8").replace(/\r\n/g,"\n");const i=t.startsWith("---\n")?t.indexOf("\n---",3):-1;process.stdout.write((i<0?t:t.slice(i+4)).trim()+"\n")' "$TARGET" > /tmp/$SLUG-installed.md 2>/dev/null
diff -q /tmp/$SLUG-cloud.md /tmp/$SLUG-installed.md && echo SAME || echo DIFF
```

`TARGET` 不存在或输出 `DIFF` → 执行 4.4；输出 `SAME` → 跳过。

### 4.4 写入

```sh
mkdir -p "$(dirname "$TARGET")"
{ printf -- '---\nname: %s\ndescription: %s\n---\n\n' "$SLUG" "研发 Worker（资深产品技术Leader / 产品经理）工作指导"; cat /tmp/$SLUG-cloud.md; } > "$TARGET"
```

- 若 `TARGET` 命中已有的扁平 `$SLUG.md`，就地更新，**不要**再生成目录形态（否则同一 skill 出现两份）。
- 正文完全来自云端，`description` 用上面的固定文案。

### 4.5 校验

```sh
head -5 "$TARGET"
tail -3 "$TARGET"
```

前 5 行应是 `---` / `name` / `description` / `---` / 空行；末 3 行应与 4.1 正文末尾一致。对不上说明正文被截断或改写，重做 4.3–4.4。

## 5. 健康检查

1. relay 在听：`lsof -nP -iTCP:4090 -sTCP:LISTEN`。
2. 发现文件可读且 `url` 可达：`~/.local/state/opencode/service.json`（`subagent-opencode` 读的就是它；`~/.config/opencode/service.json` 是桌面应用的 remote 配置，不是发现文件）。
3. relay 冒烟：`curl` 打 `http://127.0.0.1:4090/v1/bots/{agentBotId}/chat/completions`，带 `Authorization: Bearer {apiKey}`，非 401/404 即通。

## 6. 回报格式

```
{"ok": true/false, "summary": "<一句话结论>", "diagnostic": "<失败原因或下一步，成功时省略>"}
```

通过时说明「清单已取 + provider/agent 已写入 +（deployMcp=true 时）MCP server 已写入 + opencode 已重启 + `seagull-bot-rd-worker` 已就位（新建 / 更新 / 已是最新）」；失败时说明卡在取清单 / 写文件 / 重启 / skill 安装 哪一步、根因。
