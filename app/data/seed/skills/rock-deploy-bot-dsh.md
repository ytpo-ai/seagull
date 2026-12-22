---
name: rock-deploy-bot-dsh
description: 专属助理部署 bot 到 dsh 执行器：动态获取 bot 的部署清单（不写死），写入 dsh profile 的 LLM provider，重启 dsh 并收集新 launch token 回写 Rock 配置。
category: bot-deploy
tags:
  - rock
  - assistant
  - connector
  - dsh
  - deploy
metadata:
  author: opencode
  version: "0.3.1"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: medium
---

# dsh 执行器：部署 bot（写 provider + 重启 + 收 token）

把 bot 部署到 dsh = 往 dsh 服务的 profile 里加一条 LLM provider（指向 `rock-llm-relay` 的 `/v1/bots/{no}`），重启 dsh，再把 dsh 新打印的 launch token 回写给 Rock。

## 1. 先取 bot 的部署清单（不要写死）

**不要硬编码任何 bot 值**。部署时先拿到该 bot 的「LLM 代理清单」（checklist）：

- 首选：任务 prompt 里已带的部署清单（UI 触发部署时，后端会把清单塞进 prompt）。
- 回退：Rock 的 `rockBotManager.getLlmProxy(botId)`（bot 管理页「LLM 代理」抽屉同源）。

清单字段（部署配置的唯一来源）：

| 字段 | 取自 | 用途 |
|---|---|---|
| `no` | checklist.no（工号，如 B0004） | 稳定键：provider id / baseURL / 模型名 / env 键 / MCP server 名 |
| `agentBotId` | checklist.botId | 云端端点用（relay 内部解析 `no` → `agentBotId`，不落执行器配置） |
| `botName` | bot 显示名 | 仅展示/描述用（稳定键用工号 no） |
| `providerId` | checklist.providerId（= `rock-{no}`） | provider 的 key |
| `baseUrl` | checklist.baseUrl（= `http://127.0.0.1:4090/v1/bots/{no}`） | provider 的 baseURL |
| `apiKey` | checklist.apiKey（relay key） | 写进 `ROCK_KEY` 环境变量 |
| `wireProtocol` | checklist.wireProtocol | provider 的 `api` 取值（见下） |
| `modelId` | checklist.modelId（bot 绑定模型） | 模型 id |
| `modelName` | checklist.modelName（= `{modelId}/{no}`） | 模型显示名 |
| `reasoning` | checklist.reasoning（**仅 `enabled=true` 时存在**） | 推理等级：`effort` 默认档 + 六档声明（见 §2） |
| `mcp` | checklist.mcp（**仅 `deployMcp=true` 时存在**） | MCP server 配置：`{ mcpUrl, mcpApiKey }`；缺省=不部署 MCP |

取不到清单就停下来报错，不要猜值。

## 2. 写 provider 配置

文件：`~/.dsh/profiles/<profile>/cordis.patch.yml`（当前 relay provider 在 **`web`** profile；不要改 `cordis.yml`）。

在 `@deepseek-ai/dsh-llm-pi-ai` 的 `providers` 下按清单字段追加一条：

```yaml
      {providerId}:
        displayName: Rock/{no}
        apiKeyEnv: ROCK_KEY
        api: {api}
        baseURL: {baseUrl}
        reasoning: {reasoning.effort}
        models:
          - id: {modelId}
            name: {modelName}
            reasoningEfforts:
              off: off
              minimal: minimal
              low: low
              medium: medium
              high: high
              xhigh: xhigh
```

- `apiKeyEnv` 统一填 `ROCK_KEY`（LLM provider 与 MCP 共用同一个 relay key，不再按工号拆成 `ROCK_<no>_API_KEY`）。
- **`api` 由 `checklist.wireProtocol` 映射**：`anthropic-messages` → `anthropic-messages`；`openai-responses` → `openai-responses`；`chat-completions` → `openai-completions`。
- relay key 写进 `ROCK_KEY` 环境变量（启动 dsh 的同一 shell 里 export），**不落进 cordis 文件**。
- 统一命名：provider `displayName` = `Rock/{no}`，模型 `name` = `{modelId}/{no}`。
- **推理等级（仅当 `checklist.reasoning.enabled=true` 时写）**：provider 下加 `reasoning: {effort}`（取 `checklist.reasoning.effort`；**云端档位 `none` 要写成 DSH 的 `off`**；effort 缺失则省略该行）；模型下加 `reasoningEfforts` 六档映射。**`@deepseek-ai/dsh-llm-pi-ai` 的档位键只接受 `off/minimal/low/medium/high/xhigh/max`（没有 `none`，写成 `none` 会被 schema 拒绝、整个 provider 失效）**：云端 `none` → 键 `off`、wire 值 `off`；其余 `minimal/low/medium/high/xhigh` 键名 = wire 值。清单无 `reasoning` 或 `enabled=false` → 不写 `reasoning` 行、也不写 `reasoningEfforts`。

## 2b. 写 MCP server 配置（仅 deployMcp=true）

**仅当清单含 `mcp` 字段（`deployMcp=true`）时执行**；否则跳过本节，直接进入重启。

dsh 用 `@deepseek-ai/dsh-mcp-client` 挂外部 MCP server。在同一个 `cordis.patch.yml` 用 **`insert:` 形式**追加（MCP 是「新增 row」，必须走 `insert`，不能用 `id:` 定位式——否则 loader 找不到同名 row 会 warn + skip、连接不生效；relay key 走 env 引用，**不落文件**）：

```yaml
- insert:
    - id: mcp-seagull-{no}
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: seagull-{no}
        transport: streamable-http
        url: {mcpUrl}
        headers:
          Authorization: !!js '`Bearer ${process.env.ROCK_KEY}`'
        failOnStartupError: true
```

- `{no}` = checklist.no（工号）；`{mcpUrl}` = checklist.mcp.mcpUrl。
- `failOnStartupError: true`：连接失败时让 dsh 显式报错（否则 MCP 静默不生效、工具不可见）。
- MCP 与 LLM provider 共用同一个 `ROCK_KEY`（relay key，`checklist.mcp.mcpApiKey` 与 `checklist.apiKey` 同值，同一 shell / ecosystem env，**不落文件**）。
- 工具名对外呈现为 `mcp__seagull-{no}__<tool>`。
- MCP 经 relay（`/v1/bots/{no}/mcp`）转发到 seagull，relay 按 `botSessionAuth` 放行 `tools/call`；agent 调用工具需在 `arguments` 带 `botSessionAuth`（由身份 skill `bot-{no}` 生成并写入会话上下文）。

## 2c. 预装 seagull-bot-token 二进制

保证 bot 会话生成 token 时工具已就位（幂等；身份 skill 用绝对路径 `~/.cache/seagull/bin/seagull-bot-token` 调用，不依赖 PATH）：

1. 检查：`test -x ~/.cache/seagull/bin/seagull-bot-token` 且 `~/.cache/seagull/bin/seagull-bot-token --version` 返回 `1.1.0` 或更高（Windows 对应 `%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`）；满足 → 跳过。
2. 未装或版本低于 `1.1.0` → 从 Rock 安装目录/仓库根的 `packages/rock/exec_tools/seagull-bot-token/bin/` 按本地 OS/arch 复制覆盖到缓存路径：
   - Linux/macOS：`install -m 0755 <rock>/packages/rock/exec_tools/seagull-bot-token/bin/seagull-bot-token-<os>-<arch> ~/.cache/seagull/bin/seagull-bot-token`
   - Windows：复制 `seagull-bot-token-windows-<arch>.exe` → `%LOCALAPPDATA%\seagull\bin\seagull-bot-token.exe`
3. 复制后复验 `test -x` 与 `--version`；失败即停止并回报。

## 3. 重启 dsh + 收集新 token（关键）

dsh 每次重启都会打印新的 launch token，**分发任务给 dsh 必须用这个新 token**，所以重启后必须抓取并回写。

**先解析 dsh 的执行目录**（取自 Rock 工具探测结果，**不要写死机器绝对路径**）：

```sh
# Rock 工作区根（读工作区指针；未初始化时默认 ~/Documents/SeagullWorkspace）
ROOT=$(python3 -c "import json,os;print(json.load(open(os.path.expanduser('~/.rock/storages/rock/workspace.json')))['rootPath'])")
# dsh 工具连接配置（Rock 探测时写入）：rootDir = 执行器 checkout 目录；configRootDir = DSH 配置 home
CONN="$ROOT/.rock/tool-connections.json"
DSH_ROOT=$(python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['dsh']['rootDir'])" "$CONN")
DSH_HOME_DIR=$(python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['dsh']['configRootDir'])" "$CONN")
echo "ROOT=$ROOT DSH_ROOT=$DSH_ROOT DSH_HOME_DIR=$DSH_HOME_DIR"
```

> 下面命令里的 `$DSH_ROOT` / `$DSH_HOME_DIR` / `$CONN` / `$ROOT` 就是这里 `echo` 出的值。每条 bash 命令彼此独立、变量不跨调用保留：需要时把上面这段解析拼进同一条命令，或直接用 `echo` 出的绝对路径代入。

```sh
# ── 方式 A（推荐，便于观察崩溃/自动拉起）：PM2 ──────────────────────────
# 1) 把 ROCK_KEY（所有 bot 共用同一个 relay key）写进
#    "$DSH_HOME_DIR/ecosystem.web.config.cjs" 的 env，再让 PM2 启动/重载 dsh web。
pm2 startOrReload "$DSH_HOME_DIR/ecosystem.web.config.cjs"

# 2) 等它打印 token，抓出来（stdout 可能被 Node 缓冲，多等几秒，out/err 都查）
sleep 8
grep -ohE 'token=[A-Za-z0-9_-]+' /tmp/dsh-web-pm2.out.log /tmp/dsh-web-pm2.err.log 2>/dev/null | tail -1 | cut -d= -f2
# 形如启动行：dsh web: http://127.0.0.1:3080/?token=<TOKEN>

# 3) 排障入口（“dsh 过几分钟自己死掉”用 PM2 观察）
pm2 status          # restart 次数 / uptime / status
pm2 logs dsh-web    # 实时 stdout/stderr，崩溃栈会落在这里

# ── 方式 B（简单兜底，无需 PM2）：nohup 直接起 ──────────────────────────
# 必须清 DSH_HOME/DSH_PROFILE：rock 实例 shell 会继承 DSH_HOME=$HOME/.rock，
# 不清会让新进程找错 profile 报错。dsh 要求 node >=24.9，先切 nvm 到 v24。
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" && nvm use 24
lsof -ti:3080 | xargs kill
cd "$DSH_ROOT"
nohup env -u DSH_HOME -u DSH_PROFILE pnpm dsh web >/tmp/dsh-web.log 2>&1 &

# 抓 token
sleep 3
grep -oE 'token=[A-Za-z0-9_-]+' /tmp/dsh-web.log | tail -1 | cut -d= -f2
```

把新 token（和 url）回写进 Rock 的 tool-connections 配置：

- 文件：`<workspaceRoot>/.rock/tool-connections.json`（`rockToolInventory.connectionsPath` 默认值 = `rockWorkspace.rockDataDir()`，即**工作区根下的 `.rock/tool-connections.json`**）。**不要写 `~/.rock/tool-connections.json`**——`~/.rock` 是 DSH harness home，不是 Rock 读的连接配置，写那儿会被忽略。
- 工作区根 `rootPath` 从 Rock 的工作区指针取：`~/.rock/storages/rock/workspace.json` 里的 `rootPath` 字段（未初始化时默认 `~/Documents/SeagullWorkspace`）。
- 写回用**读-合并-写回**（别覆盖丢其它 tool）：

```sh
ROOT=$(python3 -c "import json,os;print(json.load(open(os.path.expanduser('~/.rock/storages/rock/workspace.json')))['rootPath'])")
P="$ROOT/.rock/tool-connections.json"
python3 - "$P" <<'PY'
import json, sys
p = sys.argv[1]
with open(p) as f:
    data = json.load(f)
d = data.setdefault("dsh", {})
d["url"] = "http://127.0.0.1:3080"
d["token"] = "<新 TOKEN>"
with open(p, "w") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
    f.write("\n")
PY
```

- **文件有 watcher，只改文件即可自动进内存，无需重启 Rock**：`rockToolInventory` 启动时对 `connectionsPath` 挂了 chokidar watcher，文件一变就 `reloadConnections()` 重读到内存；`subagent-dsh-remote` 每次 start 都走 `rockToolInventory.connectionConfig('dsh')` 从内存取 token（取不到才回退插件静态 `config.token`）。所以写文件后约 200ms（`awaitWriteFinish` 稳定性窗口）内生效。
- 注意 watcher 是**整文件重载**：直接覆盖写会丢掉其它 tool（opencode/pi 等）已存的连接条目。务必读-合并-写回完整 map（如上），或调 `setConnectionConfig('dsh', { url, token })`（@Remote，内存 + 文件一起更新、自动合并）。

> 方式 A 的 PM2 首次使用需先 `npm i -g pm2`（写 `~/.dsh`、`~/.pm2` 需 `danger-full-access`）；wrapper `~/.dsh/start-dsh-web.sh` 已固定 node v24（dsh 要求 `>=24.9`）。方式 B 无需 PM2。若 dsh 服务不是 `web` profile / 不是 3080，以实际 app 与端口为准，token 从对应日志 grep。

## 4. 确保项目 skill 已安装且最新

部署必须保证执行侧的 skill 就位，否则 bot 起来后缺能力。本工具的 skill 根目录：**`$HOME/.dsh/skills/`**（dsh 扫描 `<DSH_HOME>/skills`）。Rock 的 shell 可能继承 `DSH_HOME=~/.rock`，所以**写绝对路径 `$HOME/.dsh/skills`**，不要拼 `$DSH_HOME`。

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

> dsh 的 filesystem skill provider 会监听 skill 根目录，写入后无需重启即可被发现；想确认可看执行器下次会话是否列出对应 slug。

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


1. dsh Host 存活：`curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3080/`（401 = 要求认证，正常）。
2. relay 在听：`lsof -nP -iTCP:4090 -sTCP:LISTEN`。
3. 用新 token 换 cookie 成功（`GET /connect?token=<TOKEN>&interactions=none` 返回 302）。

## 6. 回报格式

```
{"ok": true/false, "summary": "<一句话结论>", "diagnostic": "<失败原因或下一步，成功时省略>"}
```

通过时说明「清单已取 + provider 已写入 +（deployMcp=true 时）MCP server 已写入 + dsh 已重启 + 新 token 已回写 + deploySkills 已逐个安装到位（新建 / 更新 / 已是最新）」；失败时说明卡在取清单 / 写 provider / 写 MCP / 重启 / 抓 token / skill 安装 哪一步、根因（skill 安装失败需带 slug）。
