# 开发记录：REQ-0071（Rock 执行可观测性）

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0071_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

让员工在 Rock 点「执行」后能实时看到执行进度：工作记录（Records）弹窗打开期间每 1.5s 轮询 `listWorkRecords`，实时追加渲染 step/turn/tool 执行轨迹（REQ-013 已把工作记录扩展到 step/turn 事件，本需求补「实时」这一环）。

## 2. 代码改动点

### Rock（`workspace/rock/packages/rock/rock-tasks/`）

| 文件 | 改动 |
|---|---|
| `src/client/TasksSection.tsx` | 新增 `useEffect`：`recordTarget` 非空时每 1.5s 轮询 `listWorkRecords` 并 `setRecords`，关闭弹窗时清理定时器 |

## 3. 验证

- Rock：`tsc` client 通过、vitest 8 测试通过。

## 4. 踩坑记录

- rock-tasks 客户端组件是 Cordis-free（`InjectFace`/`PropsRuntime`），Remote 是 request/response 协议，无内置推送通道；「实时」用轮询实现（1.5s 间隔），而非引入新的订阅/推送机制，符合当前架构约束。

## 5. 关联 Fix

（暂无）
