# Requirement: REQ-0184_TOOL_DEBUG_INPUT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0184 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [内部工具编辑抽屉收敛与工具调试](../plan/TOOL_INTERNAL_EDIT_DRAWER_DEBUG_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-eb788b0c-b797-43f5-8ca2-e4e97c4d5dac |
| 状态 | in-review |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-11-29 |

## 2. 需求描述

### 2.1 背景

「工具调试」需要为每个内部工具提供一份「默认调试输入」内容，作为调试 Tab 的预填值，减少人工构造参数的成本。内部工具均由 seed 创建，因此默认调试输入应作为工具的内置数据随 seed 维护，并通过 registry 透出给前端。

### 2.2 目标

为内部工具补充「默认调试输入（`debugInput`）」数据模型，由 seed 为每个内置工具内置一份默认值，并在 `GET /tools/registry` 返回中透出，供前端调试 Tab 预填。

### 2.3 验收条件

- [ ] `Tool` Schema（`tool.schema.ts`）新增 `debugInput` 字段（JSON 对象，可选）。
- [ ] `builtin-tool-catalog.ts` 中每个内置工具均内置 `debugInput`（允许按参数结构给出最小可用示例；无参工具可为空对象）。
- [ ] `getToolRegistry()` 返回每条工具记录包含 `debugInput`（`toToolView` 因 spread base 自动携带，`getToolRegistry` 显式补齐）。
- [ ] seed `sync` 模式将 `debugInput` 对齐写入存量工具文档。

## 3. 技术方案摘要

- `tool.schema.ts` 增加 `@Prop({ type: Object }) debugInput?: any;`。
- `builtin-tool-catalog.ts` 每个条目增加 `debugInput` 字段（值依据 `implementation.parameters` 的 required/properties 构造一个最小可用示例对象）。
- `tool-registry.service.ts#getToolRegistry()` 返回对象增加 `debugInput: tool.debugInput`。

### 影响范围

- **后端**：`tool.schema.ts`、`builtin-tool-catalog.ts`、`tool-registry.service.ts`。
- **前端**：无（本 REQ 仅后端数据）。
- **数据库**：`agent_tools` 集合新增 `debugInput` 字段。
- **API**：`GET /tools/registry` 返回新增 `debugInput` 字段。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0184_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- `debugInput` 仅为调试预填默认值，不影响工具执行鉴权与参数校验；执行时仍以实际提交参数为准。
- 与 REQ-0185 的前端调试 Tab 联动消费，但本 REQ 可独立验收（registry 返回 `debugInput`）。
