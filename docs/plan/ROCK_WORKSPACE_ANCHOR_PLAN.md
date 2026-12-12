# Plan: Rock 工作区/数据目录锚点重构（两层解耦）

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0295 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 优先级 | high |
| 创建日期 | 2026-12-12 |
| 分支 | `PLAN-0295/feat/connector-rock-workspace-anchor` |

> 前置：REQ-0072（Rock 本地工作空间，PLAN-0224）· REQ-0158（任务归档 `.tasks`）· ROCK_PROJECT_WORKSPACE_PLAN（PLAN-0231）

## 1. 背景

Rock 的 9 个插件把状态路径硬编码为 `../.rock/*`（相对 rock 仓库，非 workspace）；workspace 根定义 `workspace.json` 又存放在 `workspace/.rock/` 内形成自引用。rock 仓库移动即 `.rock` 失联，不同开发者无法各自设定独立 workspace。

## 2. 目标

两层解耦：workspace 根指针 + 身份密钥归 `~/.rock`（稳定引导层）；`.rock` / `projects` / `.tasks` 全部由 workspace 根推导（数据层）。rock 仓库位置不再参与任何路径定位。

## 3. 设计

```
读 ~/.rock/.../workspace.json  →  rootPath
   ├─ 身份（connector-key / relay-key）→ ~/.rock/...（per-user）
   ├─ .rock      = <rootPath>/.rock/          # bindings/deployments/bots/claims/日志
   ├─ projects   = <rootPath>/projects/
   └─ .tasks     = <rootPath>/.tasks/
```

- **引导层**：`workspace.json` + `connector-key.json` + `relay-key.json` 放 DSH 家目录（`@deepseek-ai/dsh-home-paths` 的 `dshHomePath` / `dshPath`，建议 `~/.rock/storages/rock/`）。
- **数据层**：其余 `.rock/*` 文件随 workspace 根走。

## 4. 文件级指导说明

### 4.1 `packages/rock/rock-workspace`（核心，唯一真相源）

| 文件 | 改动 |
|---|---|
| `src/index.ts` | `DEFAULT_WORKSPACE_PATH` 由 `'../.rock/workspace.json'` → `dshHomePath('storages/rock/workspace.json')`（或等价 `dshPath`）；新增 `rockDataDir()`（返回 `<rootPath>/.rock`） |
| `src/service.ts` | `projects.json` / `project-dirs.json` 随之落在 `<root>/.rock/`；构造时幂等迁移：旧 `../.rock/workspace.json` 存在且新位置不存在 → 读旧写新；`initialize(rootPath)` 建 `<root>/.rock/` + `<root>/projects/` |
| `src/types.ts` | 无运行时改动（如有必要补充 JSDoc） |
| `tests/` | 新增迁移幂等 + `rockDataDir()` 路径推导用例 |

### 4.2 `packages/rock/rock-onboarding`

| 文件 | 改动 |
|---|---|
| `src/index.ts` | `DEFAULT_KEY_PATH` 由 `'../.rock/connector-key.json'` → 家目录稳定路径（身份归家目录）；onboarding 设 workspace 时经 `ctx.rockWorkspace.initialize(path)` 写家目录指针 + 建 `<root>/.rock/` |
| `src/service.ts` | `persistRecord` 目标改为家目录路径 |
| `tests/` | 更新断言 |

### 4.3 其余 7 个插件（路径改由 `rootPath()` 推导）

`rock-tasks`（`archive-index.json`）、`cloud-llm-adapter`（`llm-adapter-logs.jsonl`）、`rock-llm-relay`（`relay-key.json`→家目录 + `llm-relay-logs.jsonl`→`<root>/.rock`）、`rock-bot-manager`（`bots/bindings/deployments.json`）、`rock-tool-inventory`（`tool-inventory/tool-connections.json`）、`gateway-reporter`（`events.jsonl`）、`seagull-identity`（`claims.json`）：

- 各 `DEFAULT_*_PATH` 从 `'../.rock/*'` 改为「由 `ctx.rockWorkspace.rootPath()`（或 `rockDataDir()`）推导」。
- 依赖注入：统一 `inject(['rockWorkspace'])` 或 `ctx.get('rockWorkspace')`；`rock-workspace` 先于其它插件加载。

## 5. 验收点

- 移动 rock 仓库到任意路径后，`.rock` / `projects` 仍落在 onboarding workspace 下。
- 新开发者首次 onboarding → 写 `~/.rock/.../workspace.json` → 建 `<root>/.rock/` + `<root>/projects/`。
- 迁移后密钥/绑定/部署/claims 不丢；`rock-workspace` 单测绿。

## 6. 风险与依赖

- **启动顺序**：`rock-workspace` 必须先于消费 `rootPath()` 的插件加载。
- **迁移幂等**：只在新位置缺失时读旧写新，禁止覆盖。
- **身份密钥与 workspace 解耦**：换 workspace 时身份不迁移（选型 A 的预期行为）。
