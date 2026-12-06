# Requirement: REQ-0105_ROCK_CONNECTION_CONFIG

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0105 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_CONNECTION_CONFIG_PLAN](../plan/ROCK_CONNECTION_CONFIG_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-review |
| 创建日期 | 2026-11-20 |
| 最后更新 | 2026-11-20 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

`dsh`/`opencode` 走「服务通信」通道，但连接凭据无法自动发现：`dsh web` 的 launch token 每进程随机、仅打印在启动终端，`ROCK_DSH_REMOTE_TOKEN` 常未设置；opencode 依赖 `service.json` 发现文件。调试循环因此卡在「无 token」。

### 2.2 目标

在执行器检测列表给 **opencode / dsh** 各加一个「配置」按钮：点击弹 Modal 填 `url` + `token`，持久化到 `.rock/tool-connections.json`，并同时喂给「调试」循环与「真实执行」（subagent 提供器）。

- `url`：可留空 → 调试时由专属助理自行检测（探测端口 / 读发现文件）。
- `token`：dsh **必填**；opencode 选填（token=Basic 鉴权 password，缺省读 service.json）。

### 2.3 验收条件

- [ ] `ToolDescriptor` 含 `configurable` / `requiresToken`；dsh/opencode 标记 configurable，dsh 标记 requiresToken。
- [ ] Remote 暴露 `toolDescriptors()` / `connectionConfigs()` / `setConnectionConfig(id, { url?, token? })`，持久化到 `.rock/tool-connections.json`。
- [ ] `debugPrompt(tool, connection)` 注入 url/token：url 空 → 指令自检；dsh 无 token → `debugTool` 明确报「请先配置」而非瞎试。
- [ ] `subagent-dsh-remote` 在 `start()` 读运行时 url/token 覆盖 cordis.yml 配置；`subagent-opencode` 读运行时 url+token 覆盖 service.json 发现（缺省/离线时优雅回退）。
- [ ] 前端 opencode/dsh 行有「配置」按钮 → Modal（url 可选 + token；dsh token 必填、缺省禁用保存）→ 保存持久化；复用 `ui-primitives` + i18n + `--dsw-*`。

## 3. 技术方案摘要

- **配置模型**：`ToolConnectionConfig { url?, token? }`，`rock-tool-inventory` 持久化 + 宿主侧 `connectionConfig(id)` getter。
- **调试注入**：`debugTool(id)` 读 `connections[id]` 传入 `debugPrompt`；requiresToken 且无 token 时 fail-fast。
- **真实执行**：`subagent-dsh-remote` / `subagent-opencode` 通过 `ctx.get('rockToolInventory')`（结构化、可选）读运行时配置，覆盖静态配置后回退。

### 影响范围

- **Rock 仓库**：`rock-tool-inventory`（types/detect/index/client + locales + CSS + 单测）、`subagent-dsh-remote`、`subagent-opencode`（`start()` 读运行时覆盖）。
- **Seagull 后端**：无。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0105_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 连接配置里的 token 在调试时会进入专属助理的上下文（模型可见），属本地用户自有凭据、按需提供；生产可考虑改为助理经 `tool-bash` 读文件而非写进 prompt。
- `subagent-dsh-remote` 的 `TOOL_TYPE='dsh'`、`subagent-opencode` 的 `TOOL_TYPE='opencode'` 与 inventory 工具 id 对齐。
