# <FEATURE_NAME> 功能文档（模板）

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | `<1级>_<2级>`（文件名即标识，如 `agent_skill`） |
| 所属 1 级模块 | `<module>` |
| Agent Name | <!-- 当前 harness：dsh / opencode，通过 shell 判断（$DSH_SHELL / $OPENCODE） --> |
| Agent Session | <!-- 产出/更新本文档的 DSH/Agent session 标识，通过 shell 读取 $DSH_SESSION_ID 填入，可选 --> |
| 状态 | draft / in-progress / done |
| 创建日期 | YYYY-MM-DD |
| 最后更新 | YYYY-MM-DD |

## 1. 功能设计

- 目标
- 数据结构
- 核心逻辑

## 2. 需求追溯

| Plan | Requirement | Development | Fix |
|------|------------|-------------|-----|
| [plan 名称](../plan/<PLAN>.md) | [REQ-<NNNN> 简述](../requirement/REQ-<NNNN>_<BRIEF>.md) | [开发记录](../development/REQ-<NNNN>_DEVELOPMENT.md) | [fix](../issue/fix/<FIX>.md) |

## 3. 相关文档

- 规划文档 (`docs/plan/`)
- 需求文档 (`docs/requirement/`)
- 开发总结 (`docs/development/`)
- 技术文档 (`docs/technical/`)
- API 文档 (`docs/api/`)

## 4. 相关代码文件

- 后端代码
- 前端代码
