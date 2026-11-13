# 记忆落地设计（MEMORY）

> 状态：🔶 讨论中（子主题 1–3 已确认；子主题 4「上下文注入插件化」讨论中）
> 关联：`DECISIONS.md`（D-010~D-015）· `TEAM_AND_ROLE.md`（角色体系）· `POSITIONING.md` §2.3 · 技术设计 `docs/technical/AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD`

## 1. 整体策略

- **不自研**强大记忆系统，**接入外部成熟系统**满足「存储 + 检索」（D-010）。
- **Seagull = 记忆编排层（薄）**：角色→策略路由、scope 隔离、注入组装、评价回流、岗位交接。
- **MongoDB = 编排层元数据的唯一真相源**：只存「记忆引用 ID + scope + 评价分数 + 继承关系 + provenance」，不存记忆内容（D-012）。
- **记忆内容在外部系统**（第一版 Mem0）。
- **团队文化记忆分两层（D-027）**：静态文化规范（协作规范 / 决策规则 / 验收标准，常驻注入）+ 动态文化记忆（决议 / 教训，按需检索）。
- **真相源最终裁决（D-031）**：记忆**内容**真相源 = 外部 Mem0；Mongo = 编排层**元数据**真相源。技术稿 `AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD` 中「Mongo 为内容真相源」的方向已废弃。
- **三条安全护栏不上移即丢失（D-031）**：防投毒（agent 只能写 candidate、team 需审核 promote）、provenance 溯源、scope 隔离，全部在 Seagull 编排层强制执行，不依赖 Mem0 自身能力。
- **降级不静默（D-031）**：Mem0 recall 超时 → 只注入身份内核 + `memory_degraded` 标注 + 告警；身份内核在 Seagull 侧持久化，保证 Mem0 故障时身份不丢。
- **scope 三级定案（P-004）**：`self / team(项目) / org(全局)` 三级；`plan/meeting` 作为 scope 细化是旧思路，已废弃。

## 2. 编排层边界（Seagull 保留什么）

```
Seagull 记忆编排层（薄）
  ├── 角色 → 记忆策略路由
  ├── scope 隔离（self / team(项目) / org(全局)）+ 权限校验
  ├── 注入组装（喂给 LLM Proxy / context builder）
  ├── 评价回流（记录「哪条记忆被引用/有用」，不回写外部系统）
  └── 岗位交接（记忆继承关系，指向外部系统的记忆引用）
        │  Memory SPI（统一接口）
        ▼
外部记忆系统（真相源：存储 + 语义/时间检索）
  第一版 Mem0（独立 Python 服务 + HTTP adapter）
```

## 3. 外部系统选型（第一版）

- 主力：**Mem0**（独立 Python 服务 + HTTP adapter）。
- 可选第二：**memos**（专供专属助理 verbatim，0 LLM 写入）。
- 暂缓：Graphiti / Hy-Memory / MemOS（重、贵、算力要求高）。

## 4. 角色 → 记忆策略映射

| 角色/职级 | 写入重点 | 检索重点 | scope 读范围 | 注入预算 |
|---|---|---|---|---|
| 高管 `core_kernel`（CEO/HR） | 决策史、跨项目决议、授权边界 | 决策时间线 + 战略事实 | `org` 全量 | 高（~1600 tok） |
| 经理 `manager`（PM/架构师） | 计划决策 + 理由、需求演进 | 历史计划成败（recency 加权） | `team + self` | 中（~1200 tok） |
| 执行 `executor`（工程师/设计师/测试等） | 代码约定、接口、踩坑 | 语义检索（文件路径/错误码） | `self + team` | 中（~1000 tok） |
| 专属助理 `executor` | 用户偏好、语气、性格模式 | 偏好（verbatim，第二版切 memos） | `self` 为主 | 中（~800 tok） |
| 实习生 `intern` | ❌ 不写 | ❌ 不检索 | — | 0 |
| HR bot `core_kernel` | 考核记录、市场 skill 情报、模型建议 | 考核时间线 + 情报 | `org + team` | 中（~1200 tok） |

## 5. 身份内核分级（D-014）

- **常驻**：高管 / 经理 / 专属助理（身份内核 + 决策偏好/风格）。
- **按需轻量**：执行层（仅 Self-State 三元组）。
- **无**：实习生。

## 6. scope 读取权限（D-015）

| 角色 | 读范围 |
|---|---|
| 高管 | `org` 全量 |
| 经理 | `team + self` |
| 执行层 | `self + team` |
| 专属助理 | `self` 为主，**隔离（仅本人 + HR 可读）** |
| 实习生 | 无 |

## 7. 上下文注入插件化（已确认）

- **决定主体**：场景（scenario），非 `agent.config`（D-016）。
- **粒度**：整层可插拔——每层可启用/禁用/排序，不做层内参数化（D-017）。
- **解析优先级**：`启动配置（agent start 前指定）→ 场景默认 → 全局默认`。
- **默认顺序**：静态 → 动态（可排序但默认保序，cache-friendly）。
- 典型场景示例：一对一聊天 → 关闭 collaboration 层；会议 → 开启 collaboration + meeting 上下文；计划编排 → 开启 task + plan 上下文。
