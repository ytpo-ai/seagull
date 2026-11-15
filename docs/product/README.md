# 产品文档（Product）

> 本目录承载 Seagull 的产品层表达：核心定位、产品需求、决策记录。
> 与既有文档体系的关系：`docs/product/` 是「为什么做 / 做什么」的**上游**，`docs/feature → plan → requirement → development/fix` 是「怎么做」的**下游**。

## 目录结构

| 文件 | 定位 | 内容 |
|------|------|------|
| `README.md` | 索引（本文件） | 文档导航与约定 |
| `POSITIONING.md` | **产品核心定位** | 一句话定位 / 边界 / 价值主张 / 目标用户与形态 |
| `TEAM_AND_ROLE.md` | **团队与角色设计** | 团队结构 / 4 级职级 / 特别角色 / 岗位交接 |
| `MEMORY.md` | **记忆落地设计** | 记忆策略 / 编排层 / 外部系统选型 / 角色映射 |
| `DECISIONS.md` | **已决策文档** | 讨论后已确认、作为定案的决策 |
| `PENDING_DECISIONS.md` | **待讨论决策文档** | 尚未确定、待讨论的决策点 |
| `CONNECTOR_CLIENT_AND_GATEWAY.md` | **Connector 产品设计** | ConnectorClient / ConnectorGateway 功能 + 与员工/agent bot 的关系（✅ 已确认，D-033） |

## 约定

1. **产品需求只有「确定表达」才落盘**到产品文档（本目录）；讨论中的草稿先在对话中确认，确认后再写入。
2. **决策**：已确认的写入 `DECISIONS.md`（含结论 + 理由 + 日期 + 影响）；未定的写入 `PENDING_DECISIONS.md`，讨论出结论后移入 `DECISIONS.md` 并标记已解决。
3. 决策编号：`D-<NNN>`（已决策）、`P-<NNN>`（待讨论）。
4. 产品定位定稿后，向下拆分为 `docs/plan/`（方案）→ `docs/requirement/`（需求）→ `docs/development/`（开发）。

## 当前进度

- [x] 重新定位的总体方向（内核不变 + 定位翻转）已对齐
- [x] D1/D2/D3 已决策（接入协议形态 / 内建 runtime 去留 / 记忆注入落点）
- [x] 产品核心定位（一句话定位 / 边界 / 价值主张 / 目标用户与产品形态）已落盘 `POSITIONING.md`
- [x] 团队设计（`P-002`）已解决 → `TEAM_AND_ROLE.md`
- [x] 角色体系细节与外部 agent 边界（`P-003`）已解决 → `TEAM_AND_ROLE.md`
- [ ] 记忆 scope 映射与角色新增（`P-004`）待确认（次要）
- [x] 记忆落地（编排层 / 选型 / 角色映射 / 上下文注入插件化）已确认 → `MEMORY.md`
- [x] 接入协议（Connector SPI / LLM Proxy 端点 / SDK 事件）已确认 → `docs/technical/AGENT_CONNECTOR_PROTOCOL.MD`
- [x] LLM Proxy 细节（额度 / 模型路由 / 记忆注入）已确认 → `docs/technical/LLM_PROXY_ROUTING_AND_QUOTA.MD`
- [x] 评价反馈 + Skill 总结已确认 → `docs/technical/EVALUATION_FEEDBACK_AND_SKILL.MD`
- [x] 岗位交接机制已确认 → `docs/technical/AGENT_HANDOVER.MD`
- [x] openrig 借鉴（任务队列 / 团队文化两层 / 完成=验收 / 面向团队）已吸收 → `docs/technical/WORK_QUEUE.MD`
- [x] 产品重新定位（定位 / 团队角色 / 记忆 / 四个改造细节点 / openrig 借鉴）全部聊完
- [x] Connector 产品设计（ConnectorClient 员工工作台 / ConnectorGateway / 认领模型）已确认 → `CONNECTOR_CLIENT_AND_GATEWAY.md` + D-033
- [x] 专属助理 + onboarding（复用 `human-exclusive-assistant` / 系统自动分配 / 入职流程 skill）已确认 → `DECISIONS.md` D-035
- [x] agent bot 管理（三来源统一清单 + 权限矩阵）已确认 → `DECISIONS.md` D-036
- [x] Rock 控制台页面信息架构已补充 → `CONNECTOR_CLIENT_AND_GATEWAY.md` §5.5
