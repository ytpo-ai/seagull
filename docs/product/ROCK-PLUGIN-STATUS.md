# Rock 控制台插件状态（产品真相源）

> 所属 1 级模块：`connector / connector_client`（Rock 员工工作台）
> 状态：✅ 已确认（2026-11-22，基于运行态组合 dump 盘点）
> 关联：`DECISIONS.md`（D-035 专属助理会话）· `CONNECTOR_CLIENT_AND_GATEWAY.md` · UI 描述 `ui/ROCK_MANAGEMENT.md` / `ui/ROCK_TASK_PANEL.md`

## 1. 定位

本文档是 Rock 控制台（`dsh --profile rock`，3087 端口）**插件组合的确定性事实**：哪些默认插件被禁用、哪些保留、Rock 自有插件各自做什么。

数据来源：`dsh --profile rock --dump-config` 的**运行态组合结果**（2026-11-22 盘点），而非仅读 bundle 源文件；因此能反映 profile 补丁层的实际覆盖（例如 `ui-trajectory` 的恢复）。

## 2. 组合概览

Rock profile 由以下 bundle 按顺序叠加，**后层覆盖前层**：

| 层 | 内容 |
|---|---|
| `@deepseek-ai/dsh-base` | 基础工具 / 会话 / 存储 / LLM / 沙箱等 |
| `@deepseek-ai/dsh-web-app` | 浏览器表面（UI 插件 + web 宿主 + 预设） |
| `@deepseek-ai/dsh-rock-app` | **Rock 控制台层**：剥离 agent 对话表面 + 注入 `@rock/*` 自有插件 |
| `profiles/rock/cordis.patch.yml` | 用户补丁层（含 `ui-trajectory` 恢复、`llm-cloud`/`subagent-codex`/`locale` 覆盖） |
| 其余 bundle | `experimental-plugin-market-bundle` · `experimental-inspector-profile` · `subagent-codex` · `timeline` |

顶层 row 统计：

| 状态 | 数量 | 说明 |
|---|---|---|
| ✅ 启用 | 170 | 默认启用（含 2 个显式 `disabled: false`） |
| ❌ 禁用 | 52 | `disabled: true` |
| ⚠️ 条件性 | 11 | `disabled: !!js …`，按环境动态启用 |
| 合计 | 233 | 顶层插件 row |

52 个禁用 = **24 个 base/web 默认关闭的 host 工具行**（§5）+ **28 个 Rock 层专门关掉的默认插件**（§4，另有 `ui-trajectory` 已恢复）。

## 3. Rock 自有插件（保留启用）

由 `dsh-rock-app` bundle 注入，是 Rock 工作台区别于标准 web 控制台的核心产品组合：

| 插件 id | 包名 | 功能说明 |
|---|---|---|
| `llm-cloud` | `@rock/cloud-llm-adapter` | 云端 LLM 路由：按 provider 路由到 Seagull Cloud，connector-key 认证 + `/v1/bots/{agentId}` URL，转发到 Seagull LLM Proxy |
| `llm-relay` | `@rock/rock-llm-relay` | 回环 LLM 中继（端口 4090）：给外部工具（Codex）注入 connector key 并转发到云端 Proxy |
| `rock-onboarding` | `@rock/rock-onboarding` | 首次运行 connector-key 录入向导 |
| `seagull-identity` | `@rock/seagull-identity` | 席位认领同步 + 工具绑定（按 connector-key 身份同步 claims） |
| `gateway-reporter` | `@rock/gateway-reporter` | 会话事件上报到网关；网关不可达时缓冲到本地 JSONL |
| `rock-heartbeat` | `@rock/rock-heartbeat` | 周期性向网关上报存活 |
| `rock-bot-manager` | `@rock/rock-bot-manager` | 本地 bot 注册表（自定义 bot，独立于席位认领模型） |
| `rock-observability` | `@rock/rock-observability` | 本地会话 turn/step/token 折叠（工作台仪表盘数据源） |
| `rock-console` | `@rock/rock-console` | 默认落地面板（无聊天表面）；host 半边为空（纯 client 侧） |
| `rock-tool-inventory` | `@rock/rock-tool-inventory` | 只读的已安装工具探测 |
| `rock-workspace` | `@rock/rock-workspace` | 本地员工工作区根（任务归档） |
| `rock-tasks` | `@rock/rock-tasks` | 任务队列概览 + 任务管理面板 |

委派后端（thin-relay 用）：

| 插件 id | 包名 | 功能说明 |
|---|---|---|
| `subagent-codex` | `@deepseek-ai/dsh-subagent-codex` | Codex 委派后端（one-shot Codex subagent，socket transport） |
| `subagent-dsh-sdk` | `@deepseek-ai/dsh-subagent-dsh-sdk` | DSH SDK 委派后端（子进程 stdio JSON-RPC） |
| `subagent-opencode` | `@deepseek-ai/dsh-subagent-opencode` | OpenCode 委派后端 |
| `subagent-dsh-remote` | `@deepseek-ai/dsh-subagent-dsh-remote` | DSH Remote 委派后端（连 3080 主 DSH） |

Agent 预设（`@deepseek-ai/dsh-agent-preset` 多行）：`preset-assistant`（专属助理，唯一交互例外，跑自己的 loop）、`preset-rock-codex / preset-rock-dsh / preset-rock-opencode / preset-rock-dsh-remote`（thin-relay 委派预设，一个预设只绑定一个后端）。

**保留的 DSH 对话 UI**（支撑专属助理会话与轨迹视图）：`ui-chat`、`ui-conversation`、`ui-tool`、`ui-approval`、`ui-input-trigger`、`ui-sidebar`（`showNewSession: false`）、`ui-layout`、`ui-renderer`、`ui-workspace`，以及已恢复的 `ui-trajectory`。

## 4. Rock 层专门禁用的默认插件（28 个 + 1 已恢复）

来源：`workspace/rock/packages/bundle/rock-app/cordis.patch.yml` 的 `disabled: true`。标准 web 控制台里有、Rock 为「ops 控制台」定位而剥离。

### 4.1 对话 / 会话界面（剥离 agent-chat 表面）

| 插件 id | 包名 | 状态 | 功能说明 |
|---|---|---|---|
| `ui-model-selection` | `@deepseek-ai/dsh-client-ui-model-selection` | ❌ 禁用 | 模型选择（共享模型目录 + 会话投影） |
| `ui-commands` | `@deepseek-ai/dsh-client-ui-commands` | ❌ 禁用 | 客户端命令面板（`/` 命令源、全局目录缓存） |
| `ui-skill` | `@deepseek-ai/dsh-client-ui-skill` | ❌ 禁用 | Web 技能引用 + 技能工具行 |
| `ui-reference` | `@deepseek-ai/dsh-client-ui-reference` | ❌ 禁用 | 统一 `@file` / `@session` 引用源 |
| `ui-permission` | `@deepseek-ai/dsh-client-ui-permission-presets` | ❌ 禁用 | 权限预设界面（新建会话默认 + 会话内 `/permission`） |
| `ui-agent-preset` | `@deepseek-ai/dsh-client-ui-agent-preset` | ❌ 禁用 | Agent 预设界面（默认预设 / 本会话席位 / 组合编辑器） |
| `ui-message-feedback` | `@deepseek-ai/dsh-client-ui-message-feedback` | ❌ 禁用 | 消息反馈（点赞 / 点踩 + 反馈弹窗） |
| `ui-user-questions` | `@deepseek-ai/dsh-client-ui-user-questions` | ❌ 禁用 | `ask_user_question` 提问接管 + plan-review 呈现 |
| `ui-trajectory` | `@deepseek-ai/dsh-client-ui-trajectory` | ✅ **已恢复** | 轨迹视图：事件账本 + 耗时概览 + 实时工具结果查看 |
| `ui-plan` | `@deepseek-ai/dsh-client-ui-plan` | ❌ 禁用 | 计划模式控件 + 持久化计划卡片 + 侧栏 Markdown 预览 |
| `ui-goal` | `@deepseek-ai/dsh-client-ui-goal` | ❌ 禁用 | 会话目标栏（GoalBar，悬于输入框上方） |
| `ui-attachment` | `@deepseek-ai/dsh-client-ui-attachment` | ❌ 禁用 | 附件展示（对话输入 / 消息图片 / 轨迹图片槽位） |
| `ui-cordis` | `@deepseek-ai/dsh-client-ui-cordis` | ❌ 禁用 | Cordis 动态插件定义卡片（`cordis_define` 工具行 + run/stop 开关） |
| `ui-deliverables` | `@deepseek-ai/dsh-client-ui-deliverables` | ❌ 禁用 | 变更文件卡片 + 逐文件对比 + 交付卡片 |
| `ui-workflow-run` | `@deepseek-ai/dsh-client-ui-workflow-run` | ❌ 禁用 | 持久化 workflow-run 会话节点 + 嵌套成员展开 |
| `ui-jobs` | `@deepseek-ai/dsh-client-ui-jobs` | ❌ 禁用 | 会话头后台任务列表 + 流式记录面板 |
| `message-quotes` | `@deepseek-ai/dsh-message-quotes` | ❌ 禁用 | 划选引用 + Markdown 块引用呈现 |
| `deliverable-file-references` | `@deepseek-ai/dsh-deliverable-file-references` | ❌ 禁用 | 文件链接 / 交付物的模型指引（跨 host 共享） |
| `workspace-changes` | `@deepseek-ai/dsh-workspace-changes` | ❌ 禁用 | 逐轮工作区文件变更记录（git 快照 + 全文件捕获） |

### 4.2 工作区 / 会话浏览

| 插件 id | 包名 | 状态 | 功能说明 |
|---|---|---|---|
| `ui-sidebar-files` | `@deepseek-ai/dsh-client-ui-sidebar-files` | ❌ 禁用 | 工作区文件页 + 每窗格目录树 |
| `ui-sidebar-terminal` | `@deepseek-ai/dsh-client-ui-sidebar-terminal` | ❌ 禁用 | 右侧栏交互式 shell 标签页 |
| `ui-sidebar-documentpreview` | `@deepseek-ai/dsh-client-ui-sidebar-documentpreview` | ❌ 禁用 | 侧栏文档预览（Office / Markdown / 代码 / 图片 / PDF 等） |
| `ui-open-in-app` | `@deepseek-ai/dsh-client-ui-open-in-app` | ❌ 禁用 | 「在应用中打开」子菜单 + 目录/文件原生打开控件 |
| `ui-file-actions` | `@deepseek-ai/dsh-client-ui-file-actions` | ❌ 禁用 | 原文件保存 + 图片剪贴板操作 |
| `open-in-app` | `@deepseek-ai/dsh-host-open-in-app` | ❌ 禁用 | open-in-app 宿主侧（应用目录 / 图标 / 启动路由） |

### 4.3 Agent 团队 / 子代理

| 插件 id | 包名 | 状态 | 功能说明 |
|---|---|---|---|
| `ui-agent-team` | `@deepseek-ai/dsh-client-ui-agent-team` | ❌ 禁用 | 子代理树共享任务看板 |
| `ui-subagent` | `@deepseek-ai/dsh-client-ui-subagent` | ❌ 禁用 | 子代理会话目录 + 续接路由 UI + `@` 引用源 |

### 4.4 自动化 + 「更多插件」菜单

| 插件 id | 包名 | 状态 | 功能说明 |
|---|---|---|---|
| `ui-schedule` | `@deepseek-ai/dsh-client-ui-schedule` | ❌ 禁用 | 自动化任务管理页 + 会话提醒目录 |
| `entry-customization` | `@deepseek-ai/dsh-client-ui-entry-customization` | ❌ 禁用 | 侧栏 / 会话视图 / 右侧栏插件入口定制（「更多插件」） |

> 另：`ui-sidebar` 未被 disable，但 config `showNewSession: false`，隐藏侧栏新建会话入口。

## 5. base/web 层默认关闭的 host 工具行（24 个，非 Rock 移除）

这些 `tool-*` / 命令类行在 host 层默认 `disabled: true`，**由 agent preset 内部按需挂载**（Rock 的 assistant preset 就手动挂了 `tool-bash`、`tool-todo`、`tool-skill-get`）。所有 profile 均如此，不是 Rock 特有移除。

| 插件 id | 包名 | 功能说明 |
|---|---|---|
| `tool-plugin-manager` | `@deepseek-ai/dsh-plugin-manager/tools` | 面向模型的插件管理工具（安装 / 启停 / 卸载） |
| `tool-bash` | `@deepseek-ai/dsh-tool-bash` | bash 执行工具（可带后台任务与沙箱升级） |
| `tool-pwsh` | `@deepseek-ai/dsh-tool-pwsh` | PowerShell 执行工具 |
| `tool-jobs` | `@deepseek-ai/dsh-tool-jobs` | 后台任务控制工具（`job_output` / `job_list` / `job_kill`） |
| `fs-observation-policy` | `@deepseek-ai/dsh-fs-observation-policy` | 文件上下文策略（observed-state / 先读后改 / 版本守卫） |
| `tool-fs` | `@deepseek-ai/dsh-tool-fs` | 文件系统工具（read / write / edit） |
| `tool-fs-search` | `@deepseek-ai/dsh-tool-fs-search` | 文件发现工具（glob / grep，内置 ripgrep） |
| `agent-instructions` | `@deepseek-ai/dsh-agent-instructions` | 工作区指令加载（AGENTS.md / CLAUDE.md） |
| `skill-filesystem` | `@deepseek-ai/dsh-skill-filesystem` | 本地文件系统技能提供方 |
| `tool-skill` | `@deepseek-ai/dsh-tool-skill` | 技能加载工具 |
| `command-goal` | `@deepseek-ai/dsh-command-goal` | 持久化同会话目标的斜杠命令 |
| `plan-mode` | `@deepseek-ai/dsh-plan-mode` | 逐 agent 日志化计划模式 |
| `compaction-basic` | `@deepseek-ai/dsh-compaction-basic` | token 驱动的上下文压缩策略 + LLM 摘要后端 |
| `command-compact` | `@deepseek-ai/dsh-command-compact` | 显式会话压缩斜杠命令 |
| `tool-subagent-control` | `@deepseek-ai/dsh-tool-subagent-control` | 子代理共享消息 / 中断 / 子代理发现工具 |
| `tool-subagent` | `@deepseek-ai/dsh-tool-subagent` | 子代理委派工具 |
| `tool-subagent-fork` | `@deepseek-ai/dsh-tool-subagent` | 子代理委派工具（fork 变体，同一包） |
| `workflow-ptc` | `@deepseek-ai/dsh-workflow-ptc` | 共享沙箱 Node PTC 运行时中的工作流编排 |
| `tool-workflow` | `@deepseek-ai/dsh-tool-workflow` | 工作流工具（运行 JS 编排脚本） |
| `tool-result-pruner` | `@deepseek-ai/dsh-compaction-tool-result-pruner` | 工具结果 head/middle/tail 剪枝（replay-safe） |
| `tool-todo` | `@deepseek-ai/dsh-tool-todo` | `todo_write` 工具 |
| `tool-goal` | `@deepseek-ai/dsh-tool-goal` | 同会话目标工具（带执行期权限检查） |
| `tool-web` | `@deepseek-ai/dsh-tool-web` | 网页工具（`web_search` / `web_fetch`） |
| `tool-executor-ptc` | `@deepseek-ai/dsh-tool-executor-ptc` | PTC 程序执行 + 工具绑定 + 生成的 SDK 提示 |

## 6. 条件性禁用（11 个）

`disabled: !!js …`，按运行环境动态启用，非「移除」：

| 插件 id | 包名 | 启用条件 | 功能说明 |
|---|---|---|---|
| `plugin-manager` | `@deepseek-ai/dsh-plugin-manager` | 仅当存在 `profileContext` | 当前 profile 插件 / bundle 管理 |
| `hmr` | `@deepseek-ai/dsh-hmr` | 仅当存在 `profileContext` | 模块 + profile 配置热重载 |
| `config-editor` | `@deepseek-ai/dsh-config-editor` | 仅当存在 `profileContext` | 通过 profile 补丁持久化插件配置 |
| `settings` | `@deepseek-ai/dsh-settings` | 仅当存在 `profileContext` | 抽象用户设置 seam（ctx.settings） |
| `plugin-market` | `@deepseek-ai/dsh-plugin-market` | 仅当存在 `profileContext` | 插件市场索引（Discover 页 + `plugin_market` 工具） |
| `bash-sandbox` | `@deepseek-ai/dsh-bash-sandbox` | 仅 `win32` | bash 沙箱执行器（经 ctx.sandbox 约束） |
| `pwsh-sandbox` | `@deepseek-ai/dsh-pwsh-sandbox` | 仅非 `win32` | PowerShell 沙箱执行器 |
| `desktop-product-telemetry` | `@deepseek-ai/dsh-host-product-telemetry-otel` | 仅 `desktop` | 产品使用事件（OTLP HTTP 日志） |
| `product-analytics` | `@deepseek-ai/dsh-client-product-analytics` | 仅 `desktop` | 桌面产品事件采集 + 上报 |
| `ui-sidebar-browser` | `@deepseek-ai/dsh-client-ui-sidebar-browser` | 仅 `desktop` | 右侧栏沙箱化 Web 浏览器标签页 |
| `workspace-dependencies` | `@deepseek-ai/dsh-tool-workspace-dependencies` | `!!js` 多行条件 | `load_workspace_dependencies` 工具（内置 Python/Node/pnpm 载荷） |

> Rock 跑 web（`profileContext.name !== 'desktop'`），因此 §6 中 `desktop` 专属的 3 项在 Rock 里是关闭状态；`profileContext` 相关的 5 项取决于 Rock 是否提供可编辑 profile 上下文。

## 7. 恢复方法

在第 1 类（§4）里恢复某插件：在 [`profiles/rock/cordis.patch.yml`](/Users/van/.rock/profiles/rock/cordis.patch.yml) 末尾追加（补丁层后于 `rock-app`，覆盖其 `disabled: true`）：

```yaml
- id: <插件 id>
  disabled: false
```

然后重启 3087 的 `dsh rock` 并刷新页面。`ui-trajectory` 即按此法恢复。

## 8. 已知告警

- `rock-console`（`@rock/rock-console`）启动时「failed to import」：其 host 半边（`src/index.ts`）只有 `export {}`，属纯 client 侧落地面板，由包设计决定，不影响 §4 的禁用清单与 `ui-trajectory`。

## 9. 边界

- 本文盘点的是**顶层插件 row** 的启用 / 禁用；agent preset 内部的嵌套插件（含少量嵌套 `disabled: true`）不在本节范围。
- 本文数据为 2026-11-22 运行态快照；bundle 升级或 profile 补丁变更后需重新 dump 校准。
