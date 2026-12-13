# Development: REQ-<NNNN>_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-<NNNN>_DEVELOPMENT |
| 关联 Requirement | [REQ-<NNNN>](../requirement/REQ-<NNNN>_<BRIEF>.md) |
| 所属 Feature | [<FEATURE_NAME>](../feature/<MODULE>.md) |
| 所属 Plan | [<PLAN_NAME>](../plan/<PLAN_FILE>.md) |
| 所属项目 | <!-- 可填多个项目，用 + 分隔（如 Seagull + Rock），可选 --> |
| Agent Name | <!-- 当前 Agent 工具标识，用 agent-session-recording skill 获取 --> |
| Agent Session | <!-- 执行开发的 会话标识（session id），用 agent-session-recording skill 获取，必填 --> |
| 开发日期 | YYYY-MM-DD |
| 状态 | 进行中 / 已完成 |

## 2. Commit 记录

| Commit | 说明 |
|--------|------|
| `<hash>` | <!-- 代码提交说明（subject），按提交顺序列全 --> |

## 3. 实现摘要

<!-- 概括本次开发做了什么，核心思路 -->

## 4. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| <!-- path --> | <!-- 说明 --> |

### 前端

| 文件 | 改动说明 |
|------|----------|
| <!-- path --> | <!-- 说明 --> |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| <!-- collection/field --> | <!-- 说明 --> |

## 5. 验证结果

- [ ] 单元测试通过
- [ ] Lint / TypeCheck 通过
- [ ] 功能验证通过
- 验证说明：

## 6. 踩坑记录

<!-- 开发过程中遇到的问题和解决方式，供后续参考 -->

## 7. 关联 Fix

<!-- 开发完成后产生的修复记录 -->

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| <!-- YYYY-MM-DD --> | <!-- 描述 --> | [fix](../fix/<FIX_FILE>.md) |
