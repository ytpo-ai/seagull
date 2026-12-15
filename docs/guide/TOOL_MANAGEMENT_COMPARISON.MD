# 工具/插件管理架构对比分析

> 分析日期: 2026-11-12
> 覆盖代码库: seagull（当前项目）、deepseek-harness、pi
>
> ⚠️ **2026-12-09 补充（PLAN-0290 / REQ-0212）**：① 免授权机制已由硬编码 `authFree`/`AUTH_FREE_TOOL_IDS` 改为 DB 字段 `builtinForAllBots`（工具管理页可勾选、运行时动态合并，seed 不覆盖页面设置）；② 工具执行**不再校验 `requiredPermissions`**，鉴权收敛为「工具分配即可用」（`agent.tools ∪ builtinForAllBots`），`agent.permissions` 退化为历史字段；③ 任务工具合并为 `builtin.work.task.update`，`update-status` 已下线。
>
> ⚠️ **Seagull 工具现状快照已过时**（2026-11-28 更新，以 PLAN-0276 / REQ-0172 为准）：
> 文中「26 个内置工具」「9 个 handler（含 AgentRoleToolHandler/MemoToolHandler）」「AUTH_FREE 4 个」为 2026-11-12 快照；当前为 **20 个内置工具、2 个免授权工具、7 个 handler**（`agent-role`/`memo`/`orchestration`/`requirement` handler 已下线）。工具鉴权已由「JWT（`ak_live/as_live`）」统一为 bot key / project key 双凭证（REQ-0167/0168/0170），**2026-12-15 起进一步收敛为仅 bot key（project key / 内部 HMAC 均不可执行工具）**。本节仅作跨框架架构对比参考，**Seagull 侧现状以 `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts` 为准**。

---

## 一、对比全景

| 维度 | Seagull | DeepSeek Harness | Pi |
|------|---------|------------------|-----|
| **定位** | 企业级多Agent编排平台 | AI编程Agent框架 | AI编程Agent框架 |
| **语言** | TypeScript (Nest.js) | TypeScript (Cordis) | TypeScript (自行封装) |
| **架构范式** | MVC + DI (Nest.js Module) | Effect/Plugin (Cordis) | Factory + Harness |
| **工具数** | 26个内置工具 | 8个一级工具 + MCP动态桥接 | 8个内置工具 + 扩展动态注册 |
| **扩展方式** | 硬编码switch分发 + Composio SDK | defineTool() + Cordis插件挂载 | registerTool() + jiti动态加载 |
| **Schema语言** | 自定义简化参数描述 | 自研ValueSchemaSpec DSL | TypeBox |
| **执行模型** | 同步 handler → 返回结果 | 异步 pipeline → 返回结果 | 异步 executor → 返回结果 |
| **工具⇔Agent绑定** | Bot 直接绑定（2026-11 起角色不再授权） | 全局/作用域 + Step准入 | activeToolNames过滤 |

---

## 二、Seagull 工具管理体系

### 架构分层

```
┌──────────────────────────────────────────┐
│  REST API: POST /tools/:id/execute        │  ← 外部调用入口
├──────────────────────────────────────────┤
│  Agent Loop: executeWithToolCalling()     │  ← LLM工具调用循环
├──────────────────────────────────────────┤
│  ToolService (门面)                       │
│  └─ ToolRegistryService (DB操作)         │
│  └─ ToolExecutionService (执行编排)       │
│     ├─ ToolGovernanceService (治理)       │
│     └─ ToolExecutionDispatcherService     │  ← switch分发
├──────────────────────────────────────────┤
│  Handler Services (9个处理器)             │
│  ├─ WebToolsService                      │
│  ├─ CommunicationToolHandler             │
│  ├─ AgentMasterToolHandler               │
│  ├─ AgentRoleToolHandler                 │
│  ├─ ModelToolHandler                     │
│  ├─ MemoToolHandler                      │
│  ├─ SkillToolHandler                     │
│  ├─ AuditToolHandler                     │
│  └─ MeetingToolHandler                   │
├──────────────────────────────────────────┤
│  External: Exa API, Composio SDK, Internal API  │
└──────────────────────────────────────────┘
```

### 核心机制

**1. 工具定义**: `builtin-tool-catalog.ts` 中的 `BUILTIN_TOOLS` 是唯一真相源，28个工具按 `{provider}.{namespace}.{toolkit}.{action}` 命名。

**2. 工具注册**: `ToolRegistryService.seedBuiltinTools()` 将工具定义 upsert 到 MongoDB `agent_tools` 集合。

**3. Agent-工具绑定**: 直接绑定（2026-11-20 起，角色不再参与工具授权）
- `Agent.tools[]` → Bot 直接持有的工具 ID 列表（唯一工具来源）
- `AUTH_FREE_TOOL_IDS` → 自动授予所有 Agent（免授权工具）
- ~~`AgentRole.tools[]` → 角色级工具白名单~~（已注释禁用，仅保留字段；不再作为 `Agent.tools` 的子集约束或鉴权来源）

**4. 执行流程**: `ToolExecutionService.executeTool()` → 鉴权 → 校验 → 限流 → 执行 → 结果清洗

**5. 工具调用循环**: `AgentExecutorService.executeWithToolCalling()` 中，每轮解析LLM返回的tool_call，校验是否在assignedToolIds中，调用toolService执行，结果反馈给LLM（最多30轮）

### 关键特点

- **代码静态绑定**: 添加新工具需要 (a) 加tool ID常量 (b) 加BUILTIN_TOOLS条目 (c) 加switch case (d) 写handler方法
- **DB持久化**: 所有工具元数据存储在MongoDB，运行时也查DB
- **服务端MVC**: Nest.js装饰器模式，依赖注入
- **硬编码dispatch**: switch-case语句路由到具体handler
- **治理机制完善**: 限流、熔断、幂等、审计日志

---

## 三、DeepSeek Harness 工具管理体系

### 架构分层

```
┌──────────────────────────────────────────┐
│  defineTool() API                         │  ← 开发者定义工具
├──────────────────────────────────────────┤
│  ctx.tools.register(td, opts)             │  ← 注册到作用域
│  ctx.tools.restrict({ allow, deny })      │  ← 作用域过滤
│  ctx.tools.resolve(context)               │  ← 每Step准入判定
├──────────────────────────────────────────┤
│  ToolExecutionPipeline                    │  ← 共享执行流水线
│  ├─ tools/pre-execute waterfall (权限)    │
│  ├─ Monotonic guards (单调拒绝)           │
│  ├─ ctx.approval (一次性批准)             │
│  ├─ tools/execute waterfall (超时/重试)   │
│  ├─ Tool body execute()                   │
│  ├─ projectContent (执行后内容投影)        │
│  ├─ tools/post-execute waterfall (改写)   │
│  ├─ finalizeContent (最后一英里)           │
│  └─ tools/result (同步通知)               │
├──────────────────────────────────────────┤
│  Capability Seam (三层分离)               │
│  Service定义 → Provider实现 → Consumer工具 │
├──────────────────────────────────────────┤
│  Executor: Native / PTC / Agent scoped     │
└──────────────────────────────────────────┘
```

### 核心机制

**1. 工具定义**: `defineTool()` —— 统一的工具定义DSL
```ts
defineTool({
  name, description, parameters,   // 模型可见
  output: { schema, render, presentationMeta },  // 输出契约
  execute(args, exec),             // 工具主体
  projectContent?, finalizeContent?,  // 生命周期钩子
  presentCall?, presentResult?,    // UI呈现
  timeoutMs?, deferLoading?, isConcurrencySafe?,
})
```

**2. 工具注册**: Cordis Effect-Based —— `ctx.tools.register()` 在插件被dispose时自动取消注册。

**3. 三层作用域**:
- 全局: 所有Agent可见
- Agent作用域: 特定Agent可见，同名可覆盖全局
- Step准入: `ResolvedToolSet` —— 每Step根据条件动态决定哪些工具可用

**4. 执行流水线**: 从model生成tool_call到最终结果的完整18步全生命周期:

```
model → tool/call → UI → pre-execute → guards → approval
→ execute waterfall → tool body → fs gates → owned events
→ projectContent → post-execute → normalize → finalizeContent
→ tools/result → tool/result → UI result
```

**5. PTC模式**: 所有注册的工具在PTC模式下可作为 `tools.<name>(args)` 直接调用，走 `run_code` 传输。

**6. MCP桥接**: `mcp-client/src/tools.ts` 自动从MCP server获取工具列表，生成 `mcp__<server>__<tool>` 命名的工具定义。

### Capability Seam 三层分离

每个能力拆分为三个独立包:

| 能力 | Service定义 | Provider实现 | Consumer工具 |
|------|------------|-------------|-------------|
| Shell | `shell/shell/` | `shell/bash-local/`, `shell/bash-sandbox/` | `shell/tool-bash/` |
| FS | `fs/fs/` | `fs/fs-local/`, `fs/fs-sandbox/` | `fs/tool-fs/` |
| Web | `web/web/` | `web/web-search-deepseek/`, `web/web-fetch-http/` | `web/tool-web/` |
| LSP | `lsp/lsp/` | `lsp/lsp-stdio/` | `lsp/tool-lsp/` |
| Subagent | `subagent/subagent/` | `subagent/subagent-spawn-in-process/` | `subagent/tool-subagent/` |

### 关键特点

- **一切都是插件**: 包括模型适配器、工具注册表、会话日志、Agent循环——都可被替换
- **Effect-Based**: 注册是副作用，插件卸载自动清理
- **Schema TypeScript推导**: `ValueSchemaSpec` DSL提供编译时 `InferArgs<S>` 类型推导
- **分离呈现与内容**: `output.render()` → 模型看见 | `presentCall/Result()` → UI看见（纯函数，可重放）
- **MCP桥接**: 自动发现外部MCP服务工具
- **后台Job集成**: 长运行工具通过 `ctx.jobs.start()` 管理进程生命周期
- **Bundle/Profile组合**: 通过多层bundle组装working tree，每层可被patch改写

---

## 四、Pi 工具管理体系

### 架构分层

```
┌──────────────────────────────────────────┐
│  扩展层 (Coding Agent)                    │
│  pi.registerTool(toolDefinition)          │  ← 扩展API
│  ToolDefinition → AgentTool 适配           │
├──────────────────────────────────────────┤
│  Harness层                                │
│  AgentHarnessTool<TContext>               │  ← 带上下文包装
│  持久化状态机: ToolBatch → ToolCall        │
│  Hooks: before_tool → after_tool          │
│  恢复/重放: replay: "safe"                │
├──────────────────────────────────────────┤
│  核心层 (Agent Loop)                      │
│  AgentTool<TParams, TDetails>             │  ← 基础工具类型
│  顺序/并行执行                             │
│  流式更新 + 事件发射                       │
├──────────────────────────────────────────┤
│  AI层                                     │
│  Tool<TParameters> (provider-facing)      │  ← 最底层schema
└──────────────────────────────────────────┘
```

### 核心机制

**1. 工具类型层级**: 四层类型继承
```
Tool<T>                              (packages/ai)     — provider-facing schema
  └─ AgentTool<TParams, TDetails>    (packages/agent)   — + execute, label, replay
       └─ AgentHarnessTool<TContext> (packages/agent)   — + context, invocation, memo
            └─ ToolDefinition<T>    (coding-agent)     — + renderer, promptSnippet
```

**2. 工具注册**: 两种路径
- 扩展通过 `pi.registerTool(toolDefinition)` → jiti动态加载 → `wrapToolDefinition()` 适配
- 内置工具通过工厂函数创建 `createBashTool(options?)` → 直接返回 `AgentHarnessTool`

**3. 持久化状态机**: `packages/agent/src/harness/runtime/drive/tools.ts` 中基于Session的状态管理:
```
ToolCall状态: planned → effect_pending → outcome_ready → completed
```
每个状态变迁记录工具参数、输出、检查点到持久化存储。崩溃后可根据状态恢复。

**4. 执行流程**:
```
runTools():
  1. Read ToolBatchSource (assistant message + tool calls)
  2. Materialize已有的outcome_ready结果
  3. For each tool call:
     a. prepareToolInvocation → 解析/校验/钩子
     b. publishToolIntent → 持久化参数
     c. performToolInvocation → gate.admit() → execute()
     d. publishToolOutcome → 持久化结果
  4. commitPlacement → 写入MessageEntries
```

**5. 工具Memo**: `AgentHarnessToolInvocation` 提供 `getMemo/setMemo` 持久化存储，崩溃后可安全恢复。

**6. 扩展系统**: `.pi/extensions/` 目录 + jiti运行时动态加载
```ts
// 扩展文件示例
export default function(pi) {
  pi.registerTool({ name: 'my-tool', execute: ... });
  pi.on('before:turn', handler);
}
```

### 关键特点

- **持久化状态机**: 工具执行被拆分为多个持久化步骤，支持崩溃恢复
- **Contextful工具**: `AgentHarnessTool<TContext>` 支持应用定义上下文，通过工具上下文参数注入
- **Memo系统**: 工具可通过invocation读写持久化键值存储
- **双类型工具**: 每个工具同时生成 `AgentTool`（执行用）和 `ToolDefinition`（注册用，含提示词元数据和渲染器）
- **TypeBox验证**: 使用TypeBox库做运行时Schema校验
- **Gate并发控制**: `EffectGate` 在信号取消语义中控制并发工具执行
- **Hooks管道**: before_tool可修改参数/阻止执行；after_tool可修改内容/错误/终止
- **jiti动态加载**: 扩展TypeScript文件运行时编译加载，无需预构建
- **Skills独立于Tools**: Skills通过SKILL.md文件提供上下文指令，不是可调用的工具

---

## 五、横向对比

### 5.1 扩展性

| 维度 | Seagull | DeepSeek Harness | Pi |
|------|---------|------------------|-----|
| **新工具添加方式** | 硬编码（加常量→加catalog→加switch→加handler） | `defineTool()` + Plugin挂载 | `pi.registerTool()` 或工厂函数 |
| **动态注册** | ❌ 仅DB upsert，不支持运行时插件 | ✅ Effect-based，插件加载/卸载时自动处理 | ✅ jiti动态加载扩展文件 |
| **外部工具集成** | Composio SDK（3个工具硬编码） | MCP桥接（自动发现+注册） | 无内置MCP桥接 |
| **新增工具成本** | 高（改4处代码） | 低（一个defineTool调用） | 中（工厂函数或扩展文件） |
| **工具卸载** | 需手动DB操作 | 自动（dispose fiber） | 需重启进程 |

### 5.2 执行模型

| 维度 | Seagull | DeepSeek Harness | Pi |
|------|---------|------------------|-----|
| **执行流水线** | 简单线性（鉴权→限流→执行→清洗） | 18步瀑布流水线（3个waterfall + guards + approval） | 4步状态机（prepare→publish→perform→publishOutcome） |
| **权限模型** | Role白名单 + RequiredPermissions推导 | 单调Guard（只可拒绝，不可放行）+ 审批 | before_tool钩子（可修改参数/阻止） |
| **并发策略** | 单线程server，无并发控制 | isConcurrencySafe标记 + PTC模式 | 顺序/并行执行模式 |
| **超时处理** | timeout参数 → 重试 | cooperative timeoutMs | signal.cancellation |
| **结果改写** | 清洗：屏蔽token，截断大输出 | post-execute waterfall（接受/替换/阻断/富化） | after_tool hooks（逐字段merge） |
| **崩溃恢复** | ❌ 无 | ❌ 无（依赖外部持久化） | ✅ 持久化状态机 + Memo + replay标记 |

### 5.3 Schema体系

| 维度 | Seagull | DeepSeek Harness | Pi |
|------|---------|------------------|-----|
| **Schema语言** | 简化描述 `{ query: 'string' }` | 自研 `ValueSchemaSpec` DSL | TypeBox |
| **类型推导** | ❌ 无 | ✅ `InferArgs<S>`, `InferValue<O>` | ✅ TypeBox `Static<T>` |
| **编译时检查** | ❌ 无 | ✅ 完整编译时类型推导 | ✅ TypeBox类型系统 |
| **输出Schema** | ❌ 无输出契约 | ✅ 强制 `output.schema` | ❌ 仅有参数schema |
| **Schema校验** | 自定义简单校验 | `validateJsonSchemaValue()` | TypeBox运行时校验 |

### 5.4 Agent-工具集成

| 维度 | Seagull | DeepSeek Harness | Pi |
|------|---------|------------------|-----|
| **绑定模型** | `Agent.tools[]`（Bot 直接绑定，2026-11 起） | 全局→作用域→Step准入 (层层过滤) | activeToolNames[] (按名过滤) |
| **条件工具** | ❌ 无（全或无） | ✅ `ToolRegistrationOptions.when`（每Step评估） | ❌ 无（仅按名include/exclude） |
| **作用域隔离** | ❌ 无作用域概念 | ✅ 全局/Agent作用域 + 覆盖 | ❌ 无（通过activeToolNames实现） |
| **自动授权工具** | ✅ AUTH_FREE_TOOL_IDS（4个） | ❌ 无此概念 | ❌ 无此概念 |

### 5.5 架构可组合性

| 维度 | Seagull | DeepSeek Harness | Pi |
|------|---------|------------------|-----|
| **架构粒度的纯粹性** | ⭐⭐ | ⭐⭐⭐⭐⭐ | ⭐⭐⭐ |
| **职责分离** | Handler层有分离，但dispatch硬编码 | Capability Seam：Service/Provider/Consumer三层独立包 | 两层分离（agent + coding-agent），但Provider未独立 |
| **可替换性** | 依赖注入（Nest.js DI） | 一切是插件，通过patch覆盖 | 工厂函数 + 选项注入 |
| **代码组织** | 按业务领域分handler | 按能力分独立包，每个包3个角色 | 按层级分包（ai/agent/coding-agent） |
| **清理机制** | Nest.js模块卸载 | Effect自动清理（dispose fiber） | 无自动清理 |

### 5.6 UI/呈现分离

| 维度 | Seagull | DeepSeek Harness | Pi |
|------|---------|------------------|-----|
| **UI与模型分离** | ❌ 混合在同一个description中 | ✅ 完全分离（render vs presentCall/Result） | ✅ renderCall/renderResult独立组件 |
| **可重放** | N/A | ✅ 纯函数呈现，可重放 | ❌ 依赖React组件 |
| **卡片类型** | 无 | generic, terminal, diff, read, search, web | 自定义React组件 |

---

## 六、架构亮点与可借鉴点

### 6.1 Seagull 的优点

1. **完善的治理体系**: 限流、熔断、幂等、审计日志 —— 企业级生产必备
2. **工具直接绑定 Bot**: 工具与权限直接落在 `Agent` 上，`AUTH_FREE` 机制保留（角色不再作为工具授权中间层）
3. **工具分组**: toolkit概念自动从工具ID前缀推导，自动同步到DB
4. **JWT认证**: Agent工具调用可采用JWT进行外部鉴权
5. **Context传递**: ExecutionContext支持auth、collaboration、actor多维度上下文

### 6.2 Seagull 可借鉴的改进

1. **执行流水线可扩展性**: 当前线性流程不支持中间件/钩子插入，可参考DeepSeek的waterfall模式
2. **工具定义DSL**: 当前参数使用简化描述字符串，可引入更强的Schema DSL（如TypeBox）
3. **动态插件**: 可考虑支持运行时加载插件/扩展，降低添加新工具的成本
4. **输出契约**: 引入工具输出schema，帮助LLM理解结果结构
5. **Scope概念**: 不支持工具作用域隔离（如不同租户/项目隔离），可参考Harness的Scope设计
6. **崩溃恢复**: 无持久化执行状态，长运行任务中断后无法恢复，Pi的状态机设计有参考价值
7. **UI呈现分离**: 工具的模型描述和UI呈现耦合在一起，可借鉴Harness的分离设计

### 6.3 DeepSeek Harness 的架构优势

1. **一切皆插件**: 极致可组合性，没有特权核心
2. **Effect-Based**: 注册是副作用，自动生命周期管理
3. **Capability Seam**: Service/Provider/Consumer三层分离，每层独立可替换
4. **3-Waterfall流水线**: pre-execute → execute → post-execute，每层可独立扩展
5. **PTC模式**: 工具作为一等编程语言概念，允许工具之间互相调用
6. **MCP桥接**: 自动发现外部MCP工具，动态schema生成

### 6.4 Pi 的架构优势

1. **持久化状态机**: 工具执行步骤持久化，支持崩溃恢复
2. **工具Memo**: 工具间通过持久化键值存储通信
3. **扩展系统**: jiti动态加载TypeScript扩展，无需预构建
4. **双类型工具**: 同时支持执行和注册两种类型，关注点分离
5. **Hooks系统**: before_tool/after_tool管道使工具行为可被拦截和修改
6. **Gate并发控制**: 信号取消语义中的并发执行控制

---

## 七、架构推荐

若要在Seagull中引入更先进的工具管理架构，建议优先级如下：

### 短期改进（低风险，高收益）
1. **引入工具执行Hook管道**（借鉴Pi的before/after_tool + Harness的waterfall）
   - 在ToolExecutionService中插入可扩展的钩子链
   - 支持修改参数、阻止执行、改写结果

2. **强Schema DSL**（借鉴Harness的ValueSchemaSpec或Pi的TypeBox）
   - 替代当前简化参数描述
   - 提供编译时类型推导和更精确的运行时校验

3. **UI/模型呈现分离**（借鉴Harness）
   - 工具描述与UI渲染分开管理
   - UI侧可展示更丰富的执行状态（进度、中间结果等）

### 中期改进（中风险，高收益）
4. **支持动态工具扩展**（借鉴Pi的extensions + jiti）
   - 允许通过插件文件动态注册工具
   - 降低添加工具的成本

5. **引入Scope概念**（借鉴Harness）
   - 支持租户/项目级别的工具作用域
   - 允许不同应用场景下的工具覆盖

### 长期改进（高风险，高收益）
6. **工具执行持久化**（借鉴Pi）
   - 引入执行状态机
   - 支持长运行任务的崩溃恢复

7. **能力三层分离**（借鉴Harness）
   - 将工具拆分为Service → Provider → Consumer
   - 支持不同实现的自由替换
