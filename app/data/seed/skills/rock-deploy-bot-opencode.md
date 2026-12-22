---
name: rock-deploy-bot-opencode
description: 专属助理部署 bot 到 opencode 执行器：动态获取 bot 的部署清单（不写死），写入 opencode 的 provider + agent 配置并重启 opencode。
category: bot-deploy
tags:
  - rock
  - assistant
  - connector
  - opencode
  - deploy
metadata:
  author: opencode
  version: "0.2.0"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: medium
---

# opencode 执行器：部署 bot（写 provider + agent + 重启）

把 bot 部署到 opencode = 在 opencode 全局配置里加一个 provider（指向 `rock-llm-relay` 的 `/v1/bots/{no}`）+ 一个 agent（model 指向该 provider），然后重启 opencode。

## 1. 先取 bot 的部署清单（不要写死）

**不要硬编码任何 bot 值**。部署时先拿到该 bot 的「LLM 代理清单」（checklist）：

- 首选：任务 prompt 里已带的部署清单（UI 触发部署时，后端会把清单塞进 prompt）。
- 回退：Rock 的 `rockBotManager.getLlmProxy(botId)`（bot 管理页「LLM 代理」抽屉同源）。

清单字段（部署配置的唯一来源）：

| 字段 | 取自 | 用途 |
|---|---|---|
| `no` | checklist.no（工号，如 B0004） | 稳定键：provider id / baseURL / 模型名 / MCP server 名 |
| `agentBotId` | checklist.botId | 云端端点用（relay 内部解析 `no` → `agentBotId`，不落执行器配置） |
| `botName` | bot 显示名 | 仅展示/描述用（如 agent description；稳定键用工号 no） |
| `providerId` | checklist.providerId（= `rock-{no}`） | provider 的 key |
| `baseUrl` | checklist.baseUrl（= `http://127.0.0.1:4090/v1/bots/{no}`） | provider 的 baseURL |
| `apiKey` | checklist.apiKey（relay key） | provider 的 apiKey |
| `wireProtocol` | checklist.wireProtocol | provider 的 `npm` 包取值（见下） |
| `modelId` | checklist.modelId（bot 绑定模型） | 模型 id |
| `modelName` | checklist.modelName（= `{modelId}/{no}`） | 模型显示名 |
| `mcp` | checklist.mcp（**仅 `deployMcp=true` 时存在**） | MCP server 配置：`{ mcpUrl, mcpApiKey }`；缺省=不部署 MCP |

取不到清单就停下来报错，不要猜值。

## 2. 写 provider + agent 配置

文件：`~/.config/opencode/opencode.json`（全局）。追加时保持 JSON 合法。

在 `provider` 键下追加 provider：

```jsonc
"{providerId}": {
  "name": "Rock/{no}",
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

- 统一命名：provider `name` = `Rock/{no}`，模型 `name` = `{modelId}/{no}`；会话选择器显示 `Rock/{no} / {modelId}/{no}`。
- **`npm` 包由 `checklist.wireProtocol` 映射**：`chat-completions` → `@ai-sdk/openai-compatible`；`openai-responses` → `@ai-sdk/openai`；`anthropic-messages` → `@ai-sdk/anthropic`。注意 opencode 没有 `api` 字段，协议由 `npm` 包隐式决定；且 provider 级 `npm` 只有在同 provider 下也配置 `models` 才生效。
- agent 的 `model` 是 `{providerId}/{modelId}`（provider id / model id，不是显示名）。

## 2b. 写 MCP server 配置（仅 deployMcp=true）

**仅当清单含 `mcp` 字段（`deployMcp=true`）时执行**；否则跳过本节，直接进入重启。

在同一个 `opencode.json` 顶层追加 `mcp` 键（与 `provider`/`agents` 平级）：

```jsonc
"mcp": {
  "seagull-{no}": {
    "type": "remote",
    "url": "{mcpUrl}",
    "oauth": false,
    "headers": { "Authorization": "Bearer {mcpApiKey}" }
  }
}
```

- `{no}` = checklist.no（工号）；`{mcpUrl}` = checklist.mcp.mcpUrl；`{mcpApiKey}` = checklist.mcp.mcpApiKey。
- `"oauth": false` 必填：opencode V2 的 remote MCP 默认走 OAuth；本 relay 用 `Authorization: Bearer` 头鉴权、不走 OAuth，不关掉会触发一次多余的 OAuth 发现/登录流程。
- **不要写 `enabled` 字段**：opencode V2 的 MCP server 没有 `enabled` 字段（那是 V1 遗留），开关字段是 `disabled`（默认 `false`，即「配置即自动连接」）。因此无需任何「开启」标记，缺省即连接。
- opencode 无官方 env 引用机制时，relay key 明文落进 `opencode.json`（风险已提示）；若确认支持 `{env:VAR}` 插值，可改 `"Authorization": "Bearer {env:ROCK_KEY}"` 并把 key 写进该环境变量。
- MCP 经 relay（`/v1/bots/{no}/mcp`）转发到 seagull，relay 按 `botSessionAuth` 放行 `tools/call`；agent 调用工具需在 `arguments` 带 `botSessionAuth`（由身份 skill `bot-{no}` 生成并写入会话上下文）。

## 2c. 预装 seagull-bot-token 二进制

保证 bot 会话生成 token 时工具已就位（幂等；身份 skill 用绝对路径 `~/.cache/seagull/bin/seagull-bot-token` 调用，不依赖 PATH）：

1. 检查：`test -x ~/.cache/seagull/bin/seagull-bot-token` 且 `~/.cache/seagull/bin/seagull-bot-token --version` 返回 `1.1.0` 或更高（Windows 对应 `%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`）；满足 → 跳过。
2. 未装或版本低于 `1.1.0` → 从 Rock 安装目录/仓库根的 `packages/rock/exec_tools/seagull-bot-token/bin/` 按本地 OS/arch 复制覆盖到缓存路径：
   - Linux/macOS：`install -m 0755 <rock>/packages/rock/exec_tools/seagull-bot-token/bin/seagull-bot-token-<os>-<arch> ~/.cache/seagull/bin/seagull-bot-token`
   - Windows：复制 `seagull-bot-token-windows-<arch>.exe` → `%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`
3. 复制后复验 `test -x` 与 `--version`；失败即停止并回报。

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

部署必须保证执行侧的 skill 就位，否则 bot 起来后缺能力。opencode 官方发现规则（<https://opencode.ai/zh/docs/skills/>）会扫描全局和项目级目录。Rock 默认统一写**全局根目录**：

- **全局（默认）**：`$HOME/.config/opencode/skills/`（兼容旧版 `$HOME/.config/opencode/skill/`）；
- 项目级 `<项目目录>/.opencode/skills/` 也会被 opencode 发现，但部署会话与 bot 会话的 cwd 可能不同，Rock 不默认写项目级。

Rock 的暂存形态会直接给出 `target` 绝对路径，**以 target 为准**；内联形态按 §4.2 的 `ROOT` 定位。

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

> opencode 从 skill 根目录加载 skill，写入后无需重启；想确认可看执行器下次会话是否列出对应 slug。

### 4.2 内联形态（回退）：逐字写入

仅当 `deploySkills` 项里带 `markdown` 时使用。先确定根目录（全局默认，兼容旧版单数目录）：

```sh
ROOT="$HOME/.config/opencode/skills"
if [ ! -d "$ROOT" ] && [ -d "$HOME/.config/opencode/skill" ]; then ROOT="$HOME/.config/opencode/skill"; fi
mkdir -p "$ROOT"
```

对每一项：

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
2. 发现文件可读且 `url` 可达：`~/.local/state/opencode/service.json`（`subagent-opencode` 读的就是它；`~/.config/opencode/service.json` 是桌面应用的 remote 配置，不是发现文件）。
3. relay 冒烟（存活探测，非鉴权）：POST 一个最小请求到 `http://127.0.0.1:4090/v1/bots/{no}/chat/completions`，带 `Authorization: Bearer {apiKey}`，body `{"model":"seagull-relay","messages":[{"role":"user","content":"hi"}]}`。判定「存活」：HTTP 2xx；或 401/403 且响应体 `error.code` 为 `project_token_required` / `project_disabled`（说明 relay 已起来、门禁生效）。仅 404（未知 bot）、连接失败或 405 视为 relay 不可用。

## 6. 回报格式

```
{"ok": true/false, "summary": "<一句话结论>", "diagnostic": "<失败原因或下一步，成功时省略>"}
```

通过时说明「清单已取 + provider/agent 已写入 +（deployMcp=true 时）MCP server 已写入 + opencode 已重启」；失败时说明卡在取清单 / 写文件 / 重启哪一步、根因。
