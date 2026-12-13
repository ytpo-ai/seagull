# Development: REQ-0224_ROCK_WORKSPACE_ANCHOR

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0224 |
| 所属 Plan | [ROCK_TASK_ARCHIVE_PLAN](../plan/ROCK_TASK_ARCHIVE_PLAN.md)（PLAN-0224 §8 增强） |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-662c31a5-472f-4d6d-a52f-04eddebf6eb5 |
| 创建日期 | 2026-12-13 |
| 关联 Commit | `9e0ed10345` refactor(rock): 工作区/数据目录锚点重构（两层解耦） |

## 2. 实现摘要

把 Rock 的 `.rock`/`projects` 锚定到 onboarding 设定的 workspace 根，破除 `workspace.json` 自引用，落地「稳定引导层 + workspace 数据层」两层解耦：

- **引导层**：`workspace.json`（工作区根指针）+ `connector-key.json` + `relay-key.json`（身份）迁入 DSH 家目录 `~/.rock/storages/rock/`（`@deepseek-ai/dsh-home-paths` 的 `dshHomePath` 解析）。
- **数据层**：`rock-workspace` 新增 `rockDataDir()`（`<root>/.rock`，未初始化时回退旧 `../.rock`）；bindings / deployments / bots / claims / 日志 / archive-index / projects 等运营数据全部由 workspace 根推导。
- 9 个插件 `DEFAULT_*_PATH` 从 `'../.rock/*'` 改为「由 `ctx.rockWorkspace.rockDataDir()` 推导」。
- 旧 `../.rock/{workspace,connector-key,relay-key}.json` 构造时幂等迁移到 home（仅在新位置缺失时读旧写新，不覆盖）。

## 3. 代码改动点

| 仓库 | 文件 | 改动 |
|------|------|------|
| Rock | `packages/rock/rock-workspace/src/{index,service}.ts` | `workspacePath` 默认改 `dshHomePath('storages/rock/workspace.json')`；新增 `rockDataDir()`；`projects.json`/`project-dirs.json` 落 `<root>/.rock`；构造时迁移旧指针 |
| Rock | `packages/rock/rock-onboarding/src/{index,service}.ts` | `keyPath` 迁 home + 旧 `../.rock/connector-key.json` 迁移 |
| Rock | `packages/rock/rock-llm-relay/src/{index,key-service}.ts` | `relay-key` 迁 home + 迁移；`logPath` 由 `rockDataDir()` 推导 |
| Rock | `packages/rock/{cloud-llm-adapter,rock-tasks,rock-bot-manager,rock-tool-inventory,gateway-reporter,seagull-identity}/src/index.ts` | 各 `DEFAULT_*_PATH` 由 `rockDataDir()` 推导 |
| Rock | `packages/bundle/rock-app/cordis.patch.yml` | 5 处 `!!js "... \|\| '../.rock/xxx'"` → `\|\| undefined`（env 覆盖仍生效，默认走运行时推导） |
| Rock | 3 个包 `package.json` + `tsconfig.json` | 补 `@deepseek-ai/dsh-home-paths` 依赖 + project reference |
| Rock | `packages/rock/rock-workspace/tests/workspace.spec.ts` | 新增 `rockDataDir()` 用例；`projects.json` 落点修正 |

## 4. 验证结果

- [x] 单元测试通过：`rock-workspace` 13/13；其余 8 包 31 文件 252/252
- [x] TypeCheck 通过：9 个改动包 `tsc -b` exit 0
- [ ] 功能验证通过（真实启动冒烟，见 §6 遗留）

## 5. 踩坑记录

- vendored schemastery 无 `.optional()` 方法（`z.string().min(1)` 默认即接受 undefined）；误用 `.optional()` 报 TS2339，移除即可。
- 引入 workspace 依赖 `@deepseek-ai/dsh-home-paths` 需同步加 `tsconfig.json` 的 project reference，否则报 TS6059/TS6307（rootDir 越界）。
- pnpm 非 TTY 下 `install` 报 `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`，用 `CI=true pnpm install --no-frozen-lockfile` 解决。

## 6. 遗留

- 未做真实启动冒烟验证（rock 启动后 `.rock`/`projects` 实际落点、onboarding 流程待确认）。
- 未初始化（onboarding 前）`rockDataDir()` 回退旧 `../.rock`（相对仓库）保持兼容，尚未彻底去 `../` 依赖。
