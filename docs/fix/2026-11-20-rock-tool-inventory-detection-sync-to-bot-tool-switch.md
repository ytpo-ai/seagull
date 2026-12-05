# Rock 执行器检测结果未同步到 Bot 卡片工具切换修复

## 1. 基本信息

- 标题：执行器检测结果未同步到 bot 管理卡片的 agent 工具切换
- 日期：2026-11-20
- 负责人：OpenCode
- 关联 Requirement：
- 所属 Feature：
- 需求管理 ID：
- OpenCode Session：
- 是否落盘（用户确认）：是

## 2. 问题现象

- 用户侧表现：在「执行器」面板点击「检测」得到的安装/运行结果，没有反映到「Bot」面板 bot 卡片的工具切换菜单；菜单仍按旧的快速 `--version` 探测结果来打「未安装」标签并禁用工具。
- 触发条件：先运行执行器检测，再打开 Bot 管理面板查看 bot 卡片的工具切换。
- 影响范围：rock 工作台「执行器」与「Bot」两个面板之间的工具安装状态同步。
- 严重程度：中

## 3. 根因分析

- 直接原因：`rock-bot-manager` 的 `installedTools()` 只调用了 `rock-tool-inventory` 的 `listTools()`（快速 `--version` 探测），没有读取执行器检测的合并结果 `detectState().statuses`。
- 深层原因：执行器检测的助理结果只写入 inventory 内部的 `state.statuses`（通过 `detectState()` 暴露），而 bot 卡片从未消费它；同时缺少检测完成后的跨面板通知，面板只能靠重新挂载才刷新。
- 相关模块/文件：
  - `workspace/rock/packages/rock/rock-bot-manager/src/index.ts`
  - `workspace/rock/packages/rock/rock-tool-inventory/src/index.ts`
  - `workspace/rock/packages/rock/rock-tool-inventory/src/types.ts`

## 4. 修复动作

- 修复方案：
  1. `installedTools()` 将检测结果 `detectState().statuses` 合并覆盖到快速探测 `listTools()` 之上（检测优先、快速探测补齐空缺），抽成纯函数 `installedToolIds` 并补单元测试。
  2. inventory 在检测完成（`finalizeDetect`）后发出 `rock-tool-inventory/detected` 事件；bot-manager 订阅并暴露 `watchDetected()` Remote 流，客户端订阅后在检测结束后即时刷新已安装工具，无需轮询。
- 代码改动点：
  - `rock-bot-manager/src/installed.ts`（新增纯函数）、`src/index.ts`（合并 + 流）、`src/client/RockBotManagerSection.tsx`（订阅流刷新）、`tests/installed.spec.ts`（新增）。
  - `rock-tool-inventory/src/types.ts`（事件声明）、`src/index.ts`（发出事件）。
  - `rock-bot-manager/package.json` + `tsconfig.json`（类型依赖与 project reference）。
- 兼容性处理：事件为 payload-free 的 emit；inventory 未挂载时 bot-manager 收不到事件，`installedTools()` 退回空列表（原有行为不变）。

## 5. 验证结果

- 验证步骤：`tsc -b`（host/client 面）、`pnpm vitest run`（两个包的测试）、`npx oxlint`（改动文件）。
- 验证结论：通过
- 测试与检查：41 个单测通过；host/client 类型检查通过；oxlint 0 error。

## 6. 风险与后续

- 已知风险：`watchDetected` 订阅初始会立即 yield 一次基线修订号，导致挂载时多一次 `installedTools()` 刷新（成本可忽略）。
- 后续优化：如需跨更多面板共享检测状态，可考虑将检测结果收敛到统一 store。
- 是否需要补充功能文档/API文档：否（已同步更新 `rock-bot-manager/README.md`）。
