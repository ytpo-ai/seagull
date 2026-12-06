# Development: REQ-0184_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0184_DEVELOPMENT |
| 关联 Requirement | [REQ-0184](../requirement/REQ-0184_TOOL_DEBUG_INPUT.md) |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [内部工具编辑抽屉收敛与工具调试](../plan/TOOL_INTERNAL_EDIT_DRAWER_DEBUG_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-eb788b0c-b797-43f5-8ca2-e4e97c4d5dac |
| 开发日期 | 2026-11-29 |
| 状态 | 已完成 |

## 2. 实现摘要

为内部工具补充「默认调试输入（`debugInput`）」数据模型：`Tool` Schema 新增可选 `debugInput` 字段，seed（`builtin-tool-catalog.ts`）为 25 个内置工具各内置一份最小可用调试参数，`GET /tools/registry` 返回透出该字段，供前端调试 Tab 预填。改动均为增量，不影响现有鉴权与参数校验逻辑。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/schemas/tool.schema.ts` | 新增 `@Prop({ type: Object }) debugInput?: any;` 字段（含注释说明用途）。 |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts` | 25 个内置工具各补 `debugInput` 默认值；`get-tool-schema` 复用 `TOOL_ID__AGENT_LIST` 常量作为示例。 |
| `app/backend/apps/agents/src/modules/tools/tool-registry.service.ts` | seed `sync` 分支 `$set` 增加 `debugInput`；`getToolRegistry()` 返回类型与映射补 `debugInput`。 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `agent_tools` 集合新增 `debugInput` 字段 | 随 seed `sync` 模式对齐写入存量工具，无需独立迁移脚本。 |

## 4. 验证结果

- [x] Lint / TypeCheck 通过（`nest build agents`、`eslint` 改动文件）
- [x] 功能验证通过（registry 返回 `debugInput`；`toToolView` 因 spread base 自动携带）
- [ ] 单元测试（未单独新增，改动为增量字段，无既有快照受影响）

## 5. 踩坑记录

- `getToolRegistry()` 显式声明了返回对象类型（非 `toToolView` 的 spread base），需在返回类型与映射对象两处同步补 `debugInput`，否则易遗漏字段或触发多余属性告警。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
