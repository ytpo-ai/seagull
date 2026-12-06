# Plan: SEAGULL_CP_M4B_REPLAN_ROCK（M4 B 轨重规划：Rock + 认领模型）

> 本文件是 [`SEAGULL_CONTROL_PLANE_PLAN`](./SEAGULL_CONTROL_PLANE_PLAN.md) 顶层 roadmap 的 **M4 B 轨重规划**，取代已回退的 [`SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN`](./SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN.md)（revoked）。
> 方向调整：从「云端 ConnectorDaemon spawn」改为「本地 Rock（基于 DSH）+ 云端 ConnectorGateway + 认领模型（D-033）」。

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorGateway / 认领模型） |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| Rock 仓库 | `/Users/van/Workspace/seagull/workspace/rock`（clone 自 `deepseek-ai/deepseek-harness`） |
| 上游 roadmap | [SEAGULL_CONTROL_PLANE_PLAN](./SEAGULL_CONTROL_PLANE_PLAN.md) §4 M4（B 轨） |
| 上游产品文档 | [CONNECTOR_CLIENT_AND_GATEWAY](../product/CONNECTOR_CLIENT_AND_GATEWAY.md) · [DECISIONS](../product/DECISIONS.md) D-033 |
| 技术设计 | [EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD](../technical/EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD) v6 |
| 状态 | approved（Phase 1/2/3 代码已落地；待宿主机手动端到端联调验证） |
| 优先级 | high |
| 创建日期 | 2026-11-14 |

## 2. 背景

M4 B 轨旧实现（云端 `ConnectorDaemon` spawn + harness + claim 端点）因「云-端分离拓扑」方向错误，已 `git revert`（commit `5bf7c52`/`19b8934`/`084d4be`），requirement REQ-0018/REQ-0019/REQ-0020 标记 revoked。

新方向（v6）：
- **Rock（礁石）** = ConnectorClient，**独立仓库**（clone DSH），跑在员工个人电脑上的**本地员工工作台**。
- **ConnectorGateway** = 云端网关，接收 Rock 出站上报 + 反向推送任务 + 下发认领关系。
- **认领模型（D-033）**：agent bot 是虚拟席位（无执行能力），人类员工**排他认领**、**离线不解除**、**长期绑定**，每个 bot **独立会话**。

事件链变化：`外部 agent 工具 → Rock → Seagull`（原为 `外部工具 → Seagull`）。

## 3. 目标

1. **Rock 本地闭环（优先，已扩展）**：clone DSH → Rock 独立仓库，验证 `subagent-codex` spawn Codex + 事件回流本地闭环，再叠加 3 插件（cloud-llm-adapter / seagull-identity / gateway-reporter）+ agent-loop 委派器化。**在此基础上扩展为「自包含本地工作台」**：
   - **Rock UI 可添加自定义 agent bot**：本地增删改查自定义 bot，bot 的上游 LLM 可为**任意官方 API + apiKey**（通用 OpenAI-compatible 多 provider），不必依赖 Seagull，从而本地即形成「agent bot → 执行」闭环。
   - **Rock 本地存 agent 工具上报的 events + 简单展示页**：复用 DSH `session-persistence`（SQLite）+ `session-stats` projection，在 Rock UI 展示「哪个 bot 执行了哪个 session、多少轮/步、用了多少 token」。
2. **Seagull 云端适配**：认领模型（D-033）+ ConnectorGateway + 事件接口改造（鉴权扩展 + 溯源 + 认领校验）。
3. **端到端联调**：认领 → 任务路由 → Rock spawn → 事件回流 → 云端评价闭环。

## 4. 执行步骤

> 执行顺序：**先 Rock 本地闭环（Phase 1，独立仓库，不依赖 Seagull 改造），再做 Seagull 云端适配（Phase 2），最后联调（Phase 3）。**

### Phase 1 · Rock 本地闭环（独立仓库，自包含工作台）

1. **clone DSH → Rock**：`git clone https://github.com/deepseek-ai/deepseek-harness.git /Users/van/Workspace/seagull/workspace/rock`，作为独立仓库（礁石）。
2. **P0 最小验证**：DSH `subagent-codex` spawn Codex + 事件回流到 session log + Web GUI 可见（验证「基于 DSH 改造」路线成立）。
3. **3 插件**：`cloud-llm-adapter`（LLM base_url 指向云端）+ `seagull-identity`（认领同步 + 工具绑定）+ `gateway-reporter`（出站上报 + 离线补传）。
4. **agent-loop 委派器化**：保留 DSH agent-loop 作调度骨架，唯一工具为 `tool-subagent`（委派 Codex/Pi/DSH），不自己 call model。
5. **本地 bot 模型 + 存储**：定义 `BotDefinition`（id / name / llm / tool），bot 来源 = 云端认领（SeatClaim）∪ 本地自定义，持久化到 `storage-sqlite`（或本地 JSON 降级）；`seagull-identity` 渲染改为 per-bot `provider/model`。
6. **LLM adapter 泛化**：`cloud-llm-adapter` 从「单一 seagull-cloud」改为「多 provider OpenAI-compatible adapter」——每个 provider 独立 `baseUrl + apiKey + 模型列表`，官方 API（DeepSeek/OpenAI/通义等）与 `seagull-cloud` 都只是其中一个 provider。
7. **Bot 管理 UI**：Client 页面（列表/新建/编辑/删除）写 `BotDefinition` 存储，热生效到 agent-loop `agents`（不重启）。
8. **本地可观测面板**：复用 `session-query` + `session-stats` projection，Client 页面按 bot 聚合展示「session / 轮数 / 步数 / token」。

### Phase 2 · Seagull 云端适配

9. **认领模型（D-033）**：新增 `seat_claims`（agent bot ↔ 员工，排他 + 长期绑定 + 独立会话）+ 任务路由（`owner=bot → 认领员工`）。
10. **ConnectorGateway**：新增 `modules/connectors/gateway/`，接收 Rock 出站上报 + 反向推送任务 + 下发认领关系。
11. **事件接口改造**：见 §6 改造清单（鉴权扩展 + 溯源字段 + 认领校验）。

### Phase 3 · 端到端联调

12. 认领 → 任务路由 → Rock spawn → 事件回流 → 云端评价闭环验收。

## 5. Requirement 拆解

> 依 `docs/rules/REQUIREMENT.md`：本 plan 拆 3 个 requirement（Rock 本地闭环 / 云端认领+Gateway / 事件改造+联调）。**追加 REQ-0027（LLM 中转）**——经用户明确要求「先实现中转」而增补的第 4 个 requirement，超出「1 plan ≤ 3 requirement」默认约束，属显式豁免。

| 编号 | 需求简述 | 状态 |
|------|----------|------|
| REQ-0024 | Rock 本地闭环（clone DSH + 3 插件 + 委派器化 + subagent 验证 + **本地 bot 管理 UI + 多 provider LLM + 本地可观测面板**） | in-progress（代码全部落地，待宿主机手动 boot 验证） |
| REQ-0025 | Seagull 认领模型（D-033）+ ConnectorGateway | done |
| REQ-0026 | 事件接口改造（鉴权/溯源/认领校验）+ 端到端联调 | done |
| REQ-0027 | LLM 中转（Rock 内网转发端点 + 云端 LLM Proxy 溯源） | done |

## 6. 事件接口改造清单（外部工具 → Rock → Seagull）

| 层 | 现状（M3） | 改造 |
|---|---|---|
| 四类事件 schema + eventId 幂等 | `POST /v1/connectors/sessions/:id/events`，批量 + 幂等 | **复用**，加可选溯源字段 |
| 鉴权 | `AgentApiKeyService.resolveAgentByKey`（agent 级） | **扩展**：新增 Rock 客户端身份（员工级），区分「直接外部工具」vs「经 Rock 转发」 |
| 事件溯源 | 无 | **新增**可选字段：`employeeId`（认领员工）/ `connectorClientId`（Rock 实例）/ `relayed`（是否经 Rock） |
| 认领校验 | 无 | **新增**：校验 `seat_claims[agentId] == employeeId`（事件对应的 agent bot 确由该员工认领） |
| Rock 注册 | 无 | **新增**（可选，第一版可省）：`POST /connectors/clients/register`（员工 + 承载 bot 列表） |
| LLM Proxy / context | `/v1/chat/completions` + `/context` | **不变**（Rock 内工具仍 base_url 指向云端） |

**最小改造结论**：核心事件 schema 和幂等复用 M3；主要新增「溯源字段 + 认领校验」；鉴权从 agent-key 扩展为「agent-key（直接）+ Rock 客户端身份（转发）」。

## 7. 关键影响点

- **Rock（独立仓库）**：DSH clone + 3 插件 + 委派器化 + **本地 bot 管理 UI + 多 provider LLM adapter（通用 OpenAI-compatible）+ 本地可观测面板**，跨仓库开发。
- **seagull backend**：新增 `seat_claims` 集合 + `modules/connectors/gateway/` + 事件接口改造（鉴权扩展 + 溯源 + 认领校验）。
- **数据库**：`seat_claims`（agent bot ↔ 员工）+ 任务路由查询。
- **API**：新增/扩展 `POST /connectors/clients/register`、事件溯源字段；复用 `/sessions/:id/events`、`/v1/chat/completions`、`/context`。
- **测试**：认领排他/离线不解除/独立会话断言 + Rock 离线补传 + 事件认领校验 + 端到端联调。

## 8. 风险与依赖

| 风险 | 缓解 |
|---|---|
| Rock 独立仓库跨仓库联调契约未冻结 | 先冻结「出站协议 + 事件 schema（含溯源字段）」再开发 |
| `subagent-codex` 事件粒度不足 | P0 最小验证优先，确认事件是否够云端评价/记忆用 |
| 长连接技术选型（WSS/MCP/A2A） | Phase 2 前定案；第一版可先「短连接批量上报 + 定时拉取」降级 |
| 认领校验增加鉴权复杂度 | 复用 M2 `agent-api-keys` + 新增 `seat_claims` 查询，保持幂等 |
| 官方 LLM apiKey 泄露面 | 走 DSH `credentials` 服务，不落明文配置；bot 存储只存引用 |
| token 口径不完整（`session-stats` 仅折输出 token `decodeTokens`） | 第一版先展示输出 token；如需 input+output 总量，扩展 `session-stats` 或新增 token projection |
| per-bot provider 动态注册（多 provider adapter） | adapter 支持 `registerAdapter(providers, adapter)` 多 provider 注册，provider id 作为 bot 配置项 |
| Bot 管理 / 可观测 UI slot 选型 | 参考 DSH Plugin Manager 管理类列表页范式，实现时选定 slot |
| 依赖 | Rock 独立仓库（DSH）；seagull 侧复用 M2（connectors 基础）+ M3（事件）+ M4a（work-queue） |

## 9. 备注

- 本 plan 的 Phase 1（Rock）在独立仓库执行，seagull 仓库仅承载 Phase 2/3。
- Phase 1 已扩展为「自包含本地工作台」：本地 bot 管理 UI + 多 provider LLM（通用 OpenAI-compatible + key）+ 本地可观测面板（复用 DSH `session-persistence`/`session-query`/`session-stats`），全程不依赖 Seagull。
- 事件接口改造（§6）的最小改造方案：先「溯源字段 + 认领校验」，Rock 注册端点第一版可省。
- 与 roadmap 依赖一致：本 plan 依赖 M2（connectors 基础）+ M3（事件上报）+ M4a（work-queue）；M5（岗位交接）不受影响。
