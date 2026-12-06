# Development: REQ-0020_CLI_LAUNCH_LIFECYCLE（cli-headless spawn + 进程生命周期）

> 关联 Plan：`docs/plan/SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN.md` · Requirement：`docs/requirement/REQ-0020_CLI_LAUNCH_LIFECYCLE.md`
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0020_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 结论

落地 cli-headless 子进程拉起 + 进程生命周期兜底（`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` §3.6，P3）：

- `ConnectorProcessService.launch`：spawn CLI + 注入环境变量三件套（`SEAGULL_BASE_URL`/`SEAGULL_SESSION_ID`/`SEAGULL_AGENT_API_KEY`）。
- exit 映射：0 = succeeded，非 0 = failed（`mapExitCode`）。
- `finalize`：崩溃/卡死兜底 → `completeSession`。
- `terminate`：SIGTERM（超时 SIGKILL 由后续超时守卫补）。
- `buildLaunchCommand`：`{prompt}` 占位符渲染（任务 title + description）。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| spawnFn 注入 | 默认 `child_process.spawn`，测试注入 fake（不真 spawn 进程） |
| 会话创建 | 复用 `ConnectorSessionService.createSession`（幂等 B3 + 注入层解析） |
| 输出回传 | v1 `stdio: 'inherit'`（stdout 直连），stdout JSONL 与 `/events` 双通道去重未做（`EXTERNAL...` §9 问题 5） |
| 分布式调度 | v1 未做（Redis 队列 + Worker + 会话所有权恢复），属后续增量 |

## 3. 实现改动

- `modules/connectors/contracts/process.types.ts`：`LaunchInput`/`ConnectorProcessHandle` + 纯函数（`buildLaunchEnv`/`mapExitCode`/`buildLaunchCommand`）。
- `modules/connectors/daemon/connector-process.service.ts`。
- `connectors.module.ts`：注册 `ConnectorProcessService`。

## 4. 验证结果

- `connector-process.service.spec.ts` 5 用例通过：buildLaunchEnv 三件套 / mapExitCode / buildLaunchCommand 占位符 / launch 注入 env + 返回 handle / finalize 兜底 completeSession。
- `build:agents` 编译通过；ESLint 通过。

## 5. 遗留 / 待确认

- **卡死探测**（inactivity 超时 SIGTERM→SIGKILL）未实现（需对齐 `agent-task.worker` 的活动感知超时）。
- **分布式调度**（ConnectorScheduler + 节点选择 + daemon 重启恢复）未实现。
- **形态 C 收敛**：旧 `OpencodeAgentExecutorEngine`/`OpenCodeAdapter`「推任务」语义未迁移为 `HarnessPreset(http-own)`（执行链路大改，建议单独排期）。
- **session token 级隔离**（P6/D-019）：第一版接受「实习生共享 agent key」。
