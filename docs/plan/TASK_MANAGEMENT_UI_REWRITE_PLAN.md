# Plan: 任务管理 UI 重写（Seagull + Rock）

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0228 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) / [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 优先级 | — |
| 创建日期 | 2026-11-17 |

> 上游：[TASK_MANAGEMENT_AUDIT.md](./TASK_MANAGEMENT_AUDIT.md)（§0.3 P2 / §2.1 / §2.2）
> 类型：plan
> 状态：✅ 已确认（2026-11-17）
> 日期：2026-11-17

## 1. 背景

`WorkQueue.tsx` 仍是「早期手写阶段」：原生控件、硬编码色值、useState 缓存服务端数据、modal 当 Sheet、原始 id / 英文 action、无分页/搜索/排序、`window.confirm`、无权限态、创建无 catch。Rock 端 `OverviewSection` 缺 loading/error、bot 名/状态未本地化、工作记录只覆盖 tool 两类。

## 2. 目标

1. `WorkQueue.tsx` 全面重写：建立 `components/ui/`、react-query、Sheet、语义色、分页/搜索/排序、四态、AlertDialog、历史/事件标签本地化。
2. Rock 端补 loading/error、本地化、工作记录事件丰富 + 结构化渲染、补「提交验收/继续」动作（两端闭环）。

## 3. 执行步骤

1. [ ] 建立 `src/components/ui/`（headless 封装 Select/Button/Sheet/Dialog/Table/AlertDialog）
2. [ ] WorkQueue.tsx 重写（数据切 react-query + 四态 + 分页/搜索/排序 + 本地化）
3. [ ] Rock OverviewSection/TasksSection 补状态 + 本地化 + 事件丰富
4. [ ] Rock 补「提交验收/继续」动作（两端闭环）

## 4. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0068 | WorkQueue.tsx 全面重写 | [链接](../requirement/REQ-0068_WORKQUEUE_UI_REWRITE.md) | draft |
| REQ-0069 | Rock 端补齐（状态/本地化/事件/闭环） | [链接](../requirement/REQ-0069_ROCK_UI_POLISH.md) | draft |

## 5. 关键影响点

- **前端**：WorkQueue.tsx + 新 ui 组件库
- **Rock**：rock-tasks OverviewSection / TasksSection / work-records / locales
- **测试**：前端 build + rock-tasks.spec

## 6. 风险与依赖

- Rock 是独立仓库，需在 `workspace/rock` 单独提交，遵守 rock 的 `docs/rules/UI.md` 与 locale-owned copy 约定。
- UI 重写依赖 REQ-0065 / REQ-0066 / REQ-0067 的动作语义已落地，避免重写后动作又变。

## 7. 验收标准

- [ ] WorkQueue.tsx 无原生控件 / 硬编码色值 / useState 缓存；四态 + 分页/搜索/排序齐备
- [ ] Rock OverviewSection 有 loading/error；bot 名/状态本地化；工作记录覆盖全事件
