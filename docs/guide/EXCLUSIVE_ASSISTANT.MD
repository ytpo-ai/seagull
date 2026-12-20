# 专属助理（Exclusive Assistant）

> 面向人类员工自动分配、绑定并常驻的助理级 Agent（`executor` 级），负责个人事务协同、入职引导与执行器运维。本文梳理其**创建时机、工作职能、Skill 机制与岗位模版机制**，属稳定项目知识，聚焦模块职责与约定而非代码结构。

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | `EXCLUSIVE_ASSISTANT` |
| 文档类型 | 稳定项目知识 |
| Agent Name | dsh |
| Agent Session | session-e38d18f9-c6b0-4ef4-9a7e-7d8be995a3f4 |
| 创建日期 | 2026-12-01 |
| 最后更新 | 2026-12-01 |

---

## 1. 定位与角色

- **角色 code**：`human-exclusive-assistant`（roleId 默认 `role-human-exclusive-assistant`），职级恒为 `executor`（执行层，无规划能力）。
- **分配模型**：由系统**自动生成并绑定**给人类员工，**不支持手动认领**（区别于「云端认领 bot」）。
- **运行形态**：常驻 Rock（员工工作台），默认在 DSH 上运行；onboarding 完成前锁定 DSH 绑定，完成后员工可改绑其他 agent 工具。
- **执行引擎**：自己跑 LLM loop（`assistant` preset），默认用 `bash` 直跑命令、**不委派 subagent**，区别于 thin-relay「只委派不思考」。
- **记忆**：常驻身份内核；记忆 scope 以 `self` 为主，且**隔离（仅本人 + HR 可读）**。

---

## 2. 创建时机

专属助理在**两个时机**被创建（逻辑集中在 `app/backend/src/modules/employees/`）：

| 时机 | 触发方式 | 说明 |
|------|---------|------|
| **自动创建（主路径）** | 创建人类员工 `POST /employees` 时 | `createEmployee → provisionOnboarding → createAndBindExclusiveAssistant`，**best-effort**：失败仅告警、不阻断员工开户；同时落 `employee_onboarding`（`status=pending`） |
| **独立邀请首次建员工** | `loginViaInvitation` 首次进入时 | 同样 best-effort 创建专属助理并落 onboarding |
| **手动补建 / 绑定** | `POST /employees/:id/exclusive-assistant/auto-create`（员工列表「生成助理」按钮） | 未绑定助理的员工可一键生成并绑定 |
| 手动绑定已有 agent | `POST /employees/:id/exclusive-assistant` | 绑定一个已存在的 agent 作为专属助理 |

创建时的关键行为：

- **启用时机**：专属助理创建时为 `isActive=false`（禁用），员工**接受邀请（首次设置密码）后**才 `isActive=true`（`auth.setInitialPassword → activateExclusiveAssistant`）。
- **同步开关**：`POST /employees` 的 `syncAssistant`（默认 `true`）控制是否随开户同步创建助理；前端「添加员工」弹窗默认勾选，取消则跳过。
- **命名**：`XX 的专属助理`（重名自动加数字后缀）。
- **配置继承**：优先按员工岗位找「岗位模版」，其次「全局模版」，无则回退默认模型 / 默认工具 / 默认 Prompt（见 §5）。
- **绑定**：写入员工 `exclusiveAssistantAgentId` + `aiProxyAgentId`，并置 `allowAIProxy=true`；同一 agent 不可被两个人类账号重复绑定。
- **onboarding 状态机**：`pending`（开账号）→ `in-progress`（加 connector key 后）→ `done / skipped`，权威在 Seagull 侧 `employee_onboarding`。

---

## 3. 工作职能

专属助理是「个人事务助理 + 入职引导人 + 执行器运维助手」三位一体：

1. **个人事务协同与执行跟进**：日程规划、任务拆解/跟进、信息整理、沟通草拟（角色 `capabilities` 定义的三项核心能力）。
2. **新员工入职引导**：引导检测 / 安装缺失的 agent 工具（codex / pi 等），过程在会话内逐步可见，安装前一次性征询同意。
3. **执行器检测与调试**：探测各执行器的「安装 + 启动」状态、对单个执行器做服务通道冒烟调试，回结构化 JSON 结论。
4. **通用约定**：不臆造（以官方文档 / 环境事实为准）；破坏性操作先征询；失败给出卡点、根因与下一步，不静默。

---

## 4. Skill 机制

专属助理的能力由**分层 Skill** 承载（`app/data/seed/skills/rock-*.md`，boot 时按 slug 幂等写入 `agent_skills`；绑定关系由 `roles.json` 的 `human-exclusive-assistant.skills` / `defaultActiveSkillIds` 字段驱动，不再硬编码）：

- **默认激活**：`rock-assistant-work-guidance`（工作指导）常驻，定义通用人格、工具约定与「场景 → skill」激活规则，入 `defaultActiveSkillIds`。
- **按场景动态检索**：接到任务后按「读技能目录摘要 → 匹配 slug → `skill-get` 取全文 → 严格执行」的协议注入对应 skill，而非一次性全量注入。

| 场景 | 应检索的 skill |
|------|---------------|
| 入职引导（装工具环境） | `rock-onboarding` |
| 工具检测（探测安装 + 启动） | `rock-runner-detection` + 全部 `rock-runner-detection-*` |
| 单工具服务通道调试 | 对应 `rock-runner-detection-<tool>`（codex / dsh / opencode / pi / claude-code / service-debug） |
| 部署 bot 到执行器 | `rock-deploy-bot-<tool>`（codex / dsh / opencode） |
| 任务回执 | `rock-task-receipt` |

核心工具：`bash`（直接跑 shell）、`ask-user`（需人工操作时请求）、`skill-get`（按 slug 取 skill 全文）。

---

## 5. 模版机制（全局 + 岗位）

「助理模版」让同一配置可复用，新员工生成专属助理时**按优先级继承**：**岗位模版 → 全局模版 → 默认配置**。

- **两级模版**：`assistantTemplateScope`（`global` / `position`）——**全局模版仅 1 个**，**每个岗位 1 个**（依赖 partial unique 索引）。
- **岗位枚举**（`position` code，8 个）：`management / product / engineering / design / operations / marketing / hr_admin / finance`。
- **设置入口**：Agents（Bot）管理 → 专属助理 Bot 卡片菜单 / 详情页菜单 →「模版」按钮 → 弹窗选择「全局 / 岗位列表」；**已占用的全局或岗位选项禁用**，提示需先解绑已有模版再绑定（仅 `human-exclusive-assistant` 角色显示入口）。
- **API**：`POST /agents/:id/assistant-template`（body `{ scope: 'global' }` 或 `{ scope: 'position', position }`）/ `DELETE /agents/:id/assistant-template` / `GET /agents/assistant-templates`（查询已占用模版）。
- **生效时机**：创建专属助理时先匹配「同岗位 + active」的岗位模版，再找「全局模版」，继承其 **model / capabilities / systemPrompt / tools / permissions / personality / learningAbility / config**；名称、roleId、tier、position 不继承（仍按员工本人固定生成）。
