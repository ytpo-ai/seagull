# Plan: AgentBot 管理 UI 规范合规与体验优化

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [智能体管理（Agent 管理）](../feature/AGENT_MG.md) |
| 需求管理 ID | 待拆解（见 §5） |
| 所属项目 | Seagull |
| OpenCode Session | — |
| 状态 | in-progress |
| 优先级 | high |
| 创建日期 | 2026-11-22 |

## 2. 背景

以 `docs/rules/UI.md` 为标准，对「AgentBot 管理」前端（列表页 `pages/Agents.tsx`、详情页 `pages/AgentDetail.tsx`、创建/编辑弹窗 `components/agents/CreateAgentModal.tsx` / `EditAgentModal.tsx`、卡片 `components/agents/AgentCard.tsx`、列表头 `components/agents/AgentListHeader.tsx`）做了逐条审计。

总体结论：功能完整度较高（增删改查、聊天、认领、助理模版、模型测试、技能绑定均有），数据层基本走 `useQuery/useMutation`；但存在大量与 UI.md 冲突的问题，集中在三类：

1. 全局滥用原生 `alert` / `window.confirm`（§4.1 明确禁止）。
2. 未复用已实现的统一 UI 组件（`components/ui/Button、ConfirmDialog、Sheet、Badge、Toast` 均已存在但未使用）。
3. 硬编码色值 / 原始 id / 原始枚举值直接上屏（暗色主题失效 + 违反「显示 name 不显示 id/枚举」）。

## 3. 审计问题清单

> 状态说明：`待处理` = 在本次优化范围内；`暂不处理` = 工具编辑相关，用户要求先搁置（见 §8 备注）；`已完成` = 本次会话已落地。

### P0（硬违规，§4 / §5 明确禁止项）

| ID | 问题 | 位置 | 违反条目 | 状态 |
|----|------|------|----------|------|
| UI-01 | 删除、释放认领用 `window.confirm` 二次确认 | `Agents.tsx:196,296` | §4.1 | 待处理 |
| UI-02 | 全链路用 `alert()` 做错误反馈（17+ 处） | `Agents.tsx` 多处、`CreateAgentModal.tsx`、`EditAgentModal.tsx` | §4.1、§4.3 | 待处理 |
| UI-03 | 停用/启用（禁用类危险操作）点击即执行，无二次确认 | `Agents.tsx:201-208`、`AgentCard.tsx:205-211` | §4.1 | 待处理 |
| UI-04 | 删除/启停/更新/创建 mutation 均无 `onError`，失败静默 | `hooks/useAgentListData.ts:33-61` | §5.3.15 | 待处理 |
| UI-05 | 工具勾选列表显示原始 `ID: {toolId}` | `CreateAgentModal.tsx:475`、`EditAgentModal.tsx` 工具页 | §5.1.1 | 暂不处理 |
| UI-06 | 工具所需权限徽标显示原始 `permissionId` | `CreateAgentModal.tsx:479-481`、`EditAgentModal.tsx` 工具页 | §5.1.1 | 暂不处理 |
| UI-07 | 技能列表显示技术字段 `slug: {skill.slug}` | `EditAgentModal.tsx` 技能页 | §5.1.1 | 待处理 |
| UI-08 | `getProviderColor` 硬编码 hex 色值并 inline style | `EditAgentModal.tsx:34-48,360,496` | §5.6.21 | 待处理 |

### P1（体验 / 一致性）

| ID | 问题 | 位置 | 违反条目 | 状态 |
|----|------|------|----------|------|
| UI-09 | 卡片标题 `agent.name` 不可点击，另设「详情」按钮 | `AgentCard.tsx:69,168-175` | §1、§8 | 待处理 |
| UI-10 | 单卡可见操作 > 3 个（聊天/详情/启停/编辑/删除/认领/模版） | `AgentCard.tsx:158-226` | §1、§5.3.12 | 待处理 |
| UI-11 | 无分页：`getAgents` 一次性拉全量 | `Agents.tsx:328`、`agentService.ts:349-352` | §5.5.19 | 待处理 |
| UI-12 | 无排序入口（仅搜索 + 筛选） | `AgentListHeader.tsx:45-89` | §1、§5.5.20 | 待处理 |
| UI-13 | 缺错误态：`useQuery` 未处理 error，失败白屏 | `Agents.tsx:60-72` | §4.4、§5.4.15 | 待处理 |
| UI-14 | 缺权限态：无「无权限」提示分支 | `Agents.tsx` | §4.4、§5.4.15 | 待处理 |
| UI-15 | tier 下拉显示原始枚举 `core_kernel（高管层）` | `CreateAgentModal.tsx:244-247`、`EditAgentModal.tsx` | §5.2.8 | 待处理 |
| UI-16 | 模型/密钥下拉显示原始 provider 英文枚举 | `CreateAgentModal.tsx:342,383`、`EditAgentModal.tsx` | §5.1.2 | 待处理 |
| UI-17 | 硬编码 Tailwind 色值（`text-green-800` 等）而非语义色 | `AgentCard.tsx`、各 Modal | §5.6.21/22 | 待处理 |
| UI-18 | 未复用 `ui/*` 组件，裸写原生控件 | 全部文件 | §5.2.9、§7.3 | 待处理 |
| UI-19 | 编辑/创建/分配用居中弹窗，而非 §3 建议的抽屉 Sheet | `CreateAgentModal.tsx:203`、`EditAgentModal.tsx:300`、`Agents.tsx:448` | §3 | 待处理 |
| UI-20 | 图标与文字间距用 `mr-*/ml-*` 而非 `gap` | `AgentCard.tsx:101` 等 | §7.6 | 待处理 |

### P2（低危）

| ID | 问题 | 位置 | 违反条目 | 状态 |
|----|------|------|----------|------|
| UI-21 | `getFounderRole` 按名字硬编码 CEO/CTO | `AgentCard.tsx:16-20` | §0 | 待处理 |
| UI-22 | `NAMESPACE_DISPLAY_MAP` 中 `builtin/composio` 未本地化 | `constants.ts:27-28` | §5.1.2 | 暂不处理 |
| UI-23 | `agentStore.ts` 缓存 agents 列表的死代码（接口数据进全局状态） | `stores/agentStore.ts` | §6.3 | 待处理 |
| UI-24 | 列表标题 `text-2xl`（§7.1 建议 `text-xl`） | `AgentListHeader.tsx:32` | §7.1 | 待处理 |
| UI-25 | 编辑弹窗关闭无「未保存变更」拦截 | `EditAgentModal.tsx` 取消按钮 | §0 | 待处理 |
| UI-26 | 「暂无匹配结果」空态仅文案，无清除筛选引导 | `Agents.tsx:374-380` | §5.4.16 | 待处理 |

### 已完成（本次会话）

| ID | 事项 | 位置 | 状态 |
|----|------|------|------|
| UI-27 | 技能编辑页新增搜索 + 分类筛选 + 绑定状态筛选 | `EditAgentModal.tsx` 技能页 | 已完成 |

### 用户第二轮诉求（2026-11-22 补充）

> 与既有清单重叠对照：`3.1 编辑改右侧抽屉` = **UI-19**（方案已确认）；`2.2 详情按钮去掉` = **UI-09**（方案已确认）；`2.5 岗位模版移到编辑` 与 **UI-10** 操作收敛同向（具体化为 UI-33）。

| ID | 诉求 | 关联既有项 | 状态 |
|----|------|-----------|------|
| UI-28 | 菜单栏「AgentBot」改名「Bot」 | — | 待处理 |
| UI-29 | 卡片：角色 + 职级合并展示（如「技术专家 - 经理层」） | — | 待处理 |
| UI-30 | 卡片：认领按钮按登录身份显示文字（管理员→「分配」，成员→「认领」），按钮移到原「详情」位 | UI-09 | 待处理 |
| UI-31 | 卡片：模型 / 工具标签后增加「技能」标签 | — | 待处理 |
| UI-32 | 卡片：删除右上角「已认领」角标，状态体现在认领按钮 | — | 待处理 |
| UI-33 | 「设为岗位模版」移入编辑-基础信息，放在「层级」下（低频收敛） | UI-10 | 待处理 |
| UI-34 | Prompt 编辑改为「从模版库导入」小按钮 + 弹窗（弹窗内场景/角色筛选 + 搜索） | — | 待处理 |
| UI-35 | 核查 Config (JSON) 作用，若无用则隐藏该字段编辑 | — | 已调研（见 §8.4） |

## 4. 执行计划（分批）

> 按「用户核心诉求 → 合规硬伤 → 一致性收尾」排序；每批可独立验收。`[ ]` 为待执行。

### B0 已完成

- [x] UI-27 技能编辑筛选搜索（`EditAgentModal.tsx` 技能页）

### B1 卡片与列表页重构（核心诉求 + 列表合规）

> 覆盖：UI-28/29/30/31/32/33、UI-09/10/21、UI-01/02/03/04（列表侧）、UI-11/12/13/14/26。
> 主要文件：`Agents.tsx`、`AgentCard.tsx`、`AgentListHeader.tsx`、`Layout.tsx`。

1. [ ] UI-28 菜单「AgentBot」→「Bot」（`Layout.tsx:74`）
2. [ ] UI-29 卡片角色 + 职级合并「技术专家 - 经理层」
3. [ ] UI-09/30 标题可点进详情、移除「详情」按钮；认领按钮移到原详情位并按身份显示文字
4. [ ] UI-31 模型/工具标签后加「技能」标签（`agent.skills?.length`）
5. [ ] UI-32 移除右上角「已认领」角标
6. [ ] UI-33 移除卡片「设为岗位模版」区块（移到编辑，见 B2）
7. [ ] UI-10 卡片操作收敛 ≤ 3
8. [ ] UI-21 移除 `getFounderRole` 硬编码
9. [ ] UI-01/03 删除/释放/停用改 `ConfirmDialog` 二次确认
10. [ ] UI-02/04 列表侧 `alert` → Toast；mutation 补 `onError`
11. [ ] UI-11/12 列表补排序 + 分页（需后端支持 `GET /agents` 分页参数）
12. [ ] UI-13/14/26 补齐错误态/权限态 + 空态引导

### B2 编辑抽屉化 + Prompt 导入 + 基础信息（核心诉求 + 编辑合规）

> 覆盖：UI-19/34/33、UI-15/16/25/35/07/08。
> 主要文件：`EditAgentModal.tsx`、`PromptTemplateRefPicker.tsx`、`components/ui/Sheet.tsx`。

1. [ ] UI-19 编辑改右侧抽屉 `Sheet`
2. [ ] UI-34 Prompt 改「从模版库导入」小按钮 + 弹窗（场景/角色筛选 + 搜索）
3. [ ] UI-33 岗位模版放入「基础信息」-「层级」下
4. [ ] UI-15/16 tier / provider 下拉枚举本地化
5. [ ] UI-25 未保存变更离开拦截
6. [ ] UI-35 Config JSON 收敛为「高级配置」折叠区
7. [ ] UI-07 技能 slug 弱化/移除
8. [ ] UI-08 `getProviderColor` 硬编码色 → 语义色

### B3 创建弹窗同步合规

> 覆盖：UI-02/04/15/16/08（创建侧）+ UI-19（创建是否改抽屉，讨论项）。

1. [ ] UI-02/04 创建弹窗 `alert` → Toast / 内联错误；`onError` 兜底
2. [ ] UI-15/16/08 tier / provider 枚举 + 色值
3. [ ] 讨论项：创建表单字段多，是否也改抽屉（§3 建议复杂表单用抽屉）

### B4 全局语义色 + 组件复用（一致性收尾）

> 覆盖：UI-17/18/20/24/23。

1. [ ] UI-17 硬编码 Tailwind 色 → 语义 token（`bg-success/warning/destructive`、`text-muted-foreground` 等）
2. [ ] UI-18 复用 `ui/Button/Input/Select/Textarea/Badge/ConfirmDialog/Sheet`
3. [ ] UI-20 图标间距 `mr-*/ml-*` → `gap`
4. [ ] UI-24 标题 `text-2xl` → `text-xl`
5. [ ] UI-23 清理 `agentStore.ts` 死代码

### B5 测试回归 + 工具编辑（后续）

1. [ ] 交互回归：卡片操作、编辑抽屉、Prompt 导入、认领/分配、分页排序
2. [ ] 工具编辑相关问题（UI-05/06/22）单独立项，本次不处理

## 5. Requirement 拆解（拟，开工时登记）

> 开工时按以下拆分登记到 `docs/requirement/INDEX.md` 并创建文件（全局唯一编号 REQ-<NNNN>）。

| 批次 | 需求简述 | 对应 UI 项 |
|------|----------|-----------|
| B1 | AgentBot 列表页 + 卡片重构（卡片信息/操作收敛/认领交互/排序分页/四态） | UI-28~33、UI-09/10/21、UI-01~04（列表侧）、UI-11/12/13/14/26 |
| B2 | Agent 编辑抽屉化 + Prompt 模版导入 + 基础信息字段调整 | UI-19/34/33、UI-15/16/25/35/07/08 |
| B3 | 创建弹窗交互合规 | UI-02/04/15/16/08（创建侧）、UI-19（讨论项） |
| B4 | 全局语义色 + 统一组件复用 | UI-17/18/20/24/23 |
| B5 | 回归测试 + 工具编辑后续 | UI-05/06/22（后置） |

## 6. 关键影响点

- **前端页面**：`pages/Agents.tsx`、`components/agents/AgentCard.tsx`、`AgentListHeader.tsx`、`CreateAgentModal.tsx`、`EditAgentModal.tsx`。
- **前端组件**：复用 `components/ui/*`（Sheet/ConfirmDialog/Badge/Button/Input/Select/Textarea）、`components/Toast.tsx` + `hooks/useToast`、`PromptTemplateRefPicker.tsx`（Prompt 导入弹窗）。
- **前端入口**：`components/Layout.tsx`（菜单改名）。
- **后端**：`GET /agents` 分页/排序参数（若后端未支持需扩展）；Config JSON 高级字段无需后端改动。
- **数据库**：不变。
- **API**：`GET /agents` 增加 `page/pageSize/sort`。
- **文档**：更新 `docs/feature/AGENT_MG.md` 需求追溯表。

## 7. 风险与依赖

- 改动面较广（列表页 + 两个弹窗 + 卡片），需按 B1~B5 分批落地并逐批回归。
- 分页依赖后端 `GET /agents` 是否支持分页参数；若需后端先行，B1 的排序分页可拆出后置。
- 编辑改抽屉涉及表单状态迁移（原居中弹窗 → Sheet），需保证未保存变更拦截不回归。
- 组件迁移（`ui/*`）与语义色改造跨文件，B4 单独成批以避免 B1~B3 反复返工；B1~B3 新增代码尽量复用 `ui/*`。
- Prompt 导入弹窗依赖 `promptRegistryService` 的场景/角色筛选接口与搜索能力，需确认现有接口是否足够。

## 8. 备注

1. **工具编辑相关暂不处理**：UI-05（工具原始 ID）、UI-06（权限原始 ID）、UI-22（namespace 未本地化）均属「工具管理」页 / 工具选择区，按用户要求本次先搁置，后续单独处理。
2. **待用户补充**：用户将补充其他需要优化的交互/UI 点，届时并入本计划并刷新问题清单与 requirement 拆解。
3. 本次已先落地一项（UI-27 技能编辑筛选搜索），代码改动在 `EditAgentModal.tsx`，已通过 `tsc --noEmit` 类型检查。
4. **Config (JSON) 作用核查结论（对应 UI-35）**：后端确在消费 `config`，不可直接删除。消费点如下：

   | 消费点 | 字段 | 证据 |
   |--------|------|------|
   | OpenCode 执行通道 | `config.execution`（provider / endpoint / endpointRef / auth_enable / request_timeout_ms / taskRouting / modelPolicy） | `agent-opencode-policy.service.ts:99-183`、`opencode.adapter.ts:30` |
   | 预算门禁 | `config.budget`（period / unit / limit） | `agent-opencode-policy.service.ts:242-249,411-431` |
   | LLM 代理 | `agent.config` | `llm-proxy.service.ts:820` |
   | 助理模版继承 | `templateAgent.config` | `employee.service.ts:613` |

   当前 UI 暴露粗糙：默认只注入 `execution.provider=opencode`，`budget.dailyCost` 已单独抽成「每日 Cost 额度」字段，其余高级字段（endpoint / modelPolicy / taskRouting 等）只能手写 JSON。**建议**把 Config JSON 收敛为「高级配置」折叠区，而非删除；是否隐藏待产品决策。
5. **执行进度**：B1~B4 已落地（REQ-0116/0117/0118 状态 `in-review`），`tsc` 与 `npm run build` 均通过。剩余：B5 交互回归测试、UI-11 分页（后端后置）、创建抽屉化讨论项、弹窗全量语义色迁移。工具编辑相关问题（UI-05/06/22）仍暂不处理。
