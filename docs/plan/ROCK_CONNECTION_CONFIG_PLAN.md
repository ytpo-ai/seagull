# Plan: ROCK_CONNECTION_CONFIG_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-20 |

## 2. 背景

`dsh`/`opencode` 的服务通信凭据无法自动发现（`dsh web` token 每进程随机、仅终端可见；opencode 依赖 `service.json`），调试循环卡在「无 token」。需要一个 UI 入口让员工显式提供 url + token，并同时喂给调试与真实执行。

## 3. 目标

1. opencode/dsh 行加「配置」按钮 → Modal 填 url + token（url 可选，dsh token 必填）。
2. 配置持久化到 `.rock/tool-connections.json`。
3. 配置同时喂「调试」循环（debugPrompt 注入）与「真实执行」（subagent-dsh-remote / subagent-opencode 读运行时覆盖）。

## 4. 执行步骤

1. [x] `rock-tool-inventory`：`ToolConnectionConfig` + `configurable`/`requiresToken` + 持久化 + Remote（`toolDescriptors`/`connectionConfigs`/`setConnectionConfig`）。
2. [x] `debugPrompt(tool, connection)` 注入 url/token；`debugTool` 对 requiresToken 且无 token 时 fail-fast。
3. [x] `subagent-dsh-remote` / `subagent-opencode` 读运行时连接配置覆盖静态配置。
4. [x] 前端：opencode/dsh 行「配置」按钮 + `ConfigModal`（url 可选 + token，dsh token 必填）+ i18n + CSS。
5. [x] 单测（debugPrompt 注入 / 配置）+ `tsc -b` + `oxlint` 通过。
6. [ ] 宿主机手动 boot 验证（配置 → 调试 → 真实执行全链路）。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0105 | 执行器连接配置（url + token） | [REQ-0105_ROCK_CONNECTION_CONFIG](../requirement/REQ-0105_ROCK_CONNECTION_CONFIG.md) | in-review |

## 6. 关键影响点

- **Rock 仓库**：`rock-tool-inventory`（types/detect/index/client + locales + CSS + 单测）、`subagent-dsh-remote`、`subagent-opencode`。
- **前端**：`ToolInventorySection.tsx`（配置按钮 + Modal）、i18n、CSS token 化。
- **文档**：`docs/feature/CONNECTOR.md` 追溯表 + 本 plan + REQ-0105。

## 7. 风险与依赖

- **token 模型可见**：调试时 token 进入专属助理上下文；本地用户自有凭据，生产可改为助理读文件。
- **运行时覆盖回退**：subagent 提供器在 `rock-tool-inventory` 未挂载时优雅回退到 cordis.yml / service.json（结构化 `ctx.get`，无包依赖）。
- **dsh url 自检**：真实执行走 subagent 提供器时 url 空仍回退默认 `baseUrl`；只有调试循环能「模型自检」。
