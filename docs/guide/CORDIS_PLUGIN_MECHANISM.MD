# Cordis 插件机制深度解析

> 基于 DeepSeek Harness 源码分析 | 分析日期: 2026-11-12

---

## 一、Cordis 是什么

Cordis 是 DeepSeek Harness 内置（vendored）的**插件框架**，位于 `vendor/cordis/`，以 `@deepseek-ai/cordis` 发布。它不是外部 npm 依赖——源代码直接放在仓库中，通过 `workspace:~` 协议引用。

**核心定位**：一个**基于 Proxy 的依赖注入容器 + 事件总线 + 效果生命周期管理器**。

Cordis 的五个核心思想（来自官方 primer）：

> 1. **插件**是实现 Service 的对象（函数/对象/类三种形态）
> 2. **Context** 是服务的仓库——`ctx.tools`、`ctx.llm` 等服务通过 key 访问而非 import 具体实现
> 3. **inject** 声明服务依赖——加载顺序由依赖决定，而非手动编排
> 4. **类型事件**用于通信——声明合并后通过 emit/waterfall/parallel/serial/bail 分发
> 5. **注册是可逆效果**——所有注册通过 `ctx.effect()` 管理，卸载时自动撤销

---

## 二、Context：Proxy 驱动的 DI 容器

### 2.1 本质：一个代理对象

```typescript
// vendor/cordis/src/context.ts (简化)
export class Context {
  constructor() {
    // 核心：把自己包装成 Proxy
    const self = new Proxy<this>(this, ReflectService.handler)
    this.root = self
    // 创建内置服务
    this.reflect = new ReflectService(self)
    this.registry = new RegistryService(self)
    this.events = new EventsService(self)
    this.logger = new LoggerService(self)
    return self  // 返回的是 Proxy！
  }
}
```

**`ctx` 是一个 Proxy**。每次读取 `ctx.tools`，代理拦截器会：

```
ctx.tools 被读取
  → ReflectService.handler.get(ctx, 'tools')
    → 在 fiber 链上查找名为 'tools' 的已提供服务
      → 找到 → 返回实现值
      → 未找到且声明了 inject → 抛出明确错误
      → 未找到且未声明 inject → 返回 undefined
```

### 2.2 三层作用域

Context 支持三种继承方式，均不修改父 Context：

| 方法 | 效果 | 用途 |
|------|------|------|
| `ctx.extend(meta)` | 原型继承父属性，meta 覆盖 | 通用子上下文 |
| `ctx.isolate(name, label?)` | 创建独立服务作用域 | 同一服务各实例隔离（如不同agent用不同shell） |
| `ctx.intercept(name, config)` | 为服务追加拦截配置 | 传递配置给服务消费者 |

```typescript
// isolate 示例：两个组各自有独立的 shell 实例
const g1 = ctx.isolate('shell', 'group1')
const g2 = ctx.isolate('shell', 'group2')
// g1 和 g2 中的 shell 是不同实例
```

### 2.3 Mixin 机制

核心服务的常用方法被 **mixin 到 `ctx` 上**，避免链式调用：

```typescript
// 源码中 mixin 声明
ctx.mixin('reflect', ['get', 'set', 'provide', 'accessor'])
ctx.mixin('fiber',  ['effect'])
ctx.mixin('registry', ['plugin', 'inject'])
ctx.mixin('events',  ['on', 'once', 'emit', 'parallel', 'serial', 'bail', 'waterfall'])
```

所以代码中可以直接写 `ctx.on(...)` 而不是 `ctx.events.on(...)`，`ctx.plugin(...)` 而不是 `ctx.registry.plugin(...)`。

---

## 三、插件形态：三种定义方式

Cordis 接受三种插件形态：

### 3.1 函数插件（最常用）

```typescript
// hello.ts
export const name = 'hello'
export const inject = ['tools']  // 声明的依赖

export function apply(ctx: Context) {
  // 注册工具、事件监听等
  ctx.tools.register(defineTool({ ... }))
}
```

- `name`：可选，用于诊断
- `inject`：必需的依赖列表，全部满足后才启动
- `apply`：插件入口函数
- Cordis 直接调用函数本身（不是 `.apply` 方法）

### 3.2 对象插件

```typescript
export const objectPlugin = {
  name: 'object-plugin',
  apply(ctx: Context) { /* ... */ },
}
```

调用 `ctx.plugin(objectPlugin)` 时，Cordis 调用 `.apply(ctx)`。

### 3.3 类插件（Service 子类）

```typescript
export class GreeterService extends Service {
  constructor(ctx: Context) {
    super(ctx, 'greeter')  // 自动注册为 ctx.greeter
  }
  greet(who: string) { return `Hello, ${who}!` }
}
```

`super(ctx, name)` 在构造时：
1. 调用 `ctx.reflect.provide(name, this)` 注册服务
2. 注册本身就是一个 effect（随 fiber 自动注销）
3. 如果服务声明了 `[Service.invoke]` → 生成可调用实例（如 `ctx.logger('name')`）

---

## 四、Fiber 状态机：插件的生命周期

### 4.1 五态流转

每个被加载的插件实例都拥有一个 **Fiber**（运行时句柄）：

```
PENDING → LOADING → ACTIVE → UNLOADING → DISPOSED
               ↘ FAILED
```

| 状态 | 含义 | 何时进入 |
|------|------|----------|
| **PENDING** | 已声明，有未满足的依赖 | `inject` 中的某个 service 还未被提供 |
| **LOADING** | `apply()` 正在执行 | 所有依赖就绪，开始加载 |
| **ACTIVE** | `apply()` 成功完成 | 插件就绪，它提供的服务现在可见 |
| **FAILED** | 启动失败 | `apply` 抛出异常 或 配置校验失败 |
| **UNLOADING** | 正在清理 | 父fiber卸载 / 依赖消失 / 手动 dispose |
| **DISPOSED** | 完全清理 | 所有 disposer 执行完毕 |

### 4.2 响应式依赖追踪

依赖注入 **不是一次性启动检查**，而是**持续追踪**：

```typescript
// fiber.ts 核心逻辑（简化）
_refresh() {
  // 为每个注入的 service 构建 epoch 字符串
  const epoch = revision + ":" + impls.map(i => i.uid).join(":")
  
  if (epoch !== this._state.epoch) {
    if (所有依赖都存在) {
      this._reload()  // PENDING → LOADING → ACTIVE
    } else {
      this._unload()  // ACTIVE → UNLOADING → DISPOSED（如有依赖消失）
    }
  }
}
```

**实际效果**: 如果热替换了 `shell` 提供者，所有 `inject: ['shell']` 的插件自动卸载旧引用、重新加载新引用。

### 4.3 `ctx.plugin()` 返回值

```typescript
const fiber = ctx.plugin(heartbeat)
// fiber.dispose() → Promise<void> — 卸载此插件（+ 所有子插件）
// fiber.state → FiberState — 当前状态
// fiber.name → string — 插件名

// 调用 dispose 后会等待所有异步清理完成
await fiber.dispose()
```

---

## 五、Effect 系统：自动清理的核心

### 5.1 `ctx.effect()` 机制

Effect 是 Cordis 的**自动清理原语**。每个 effect 记录了一个「获取资源 + 释放资源」对：

```typescript
ctx.effect(() => {
  // ─── 获取资源（在加载时执行）───
  const timer = setInterval(() => console.log('tick'), 200)
  
  // ─── 返回释放函数（在卸载时执行）───
  return () => {
    clearInterval(timer)
    console.log('cleanup done')
  }
})
```

**关键行为**:
- 加载时：立即执行回调
- 卸载时：自动执行返回的 disposer（无需手动调用）
- 多个 effect 的 disposer 按**注册逆序**执行
- 异步 disposer 并发执行（如需顺序执行，放在一个 disposer 中 await）

### 5.2 Effect 的四种形态

```typescript
type Effect<T> =
  | () => T                          // 同步函数，返回 disposer
  | Promise<() => T>                 // 异步函数，返回 disposer
  | Iterable<() => T>               // 生成器，逐个注册 disposer
  | AsyncIterable<() => T>          // 异步生成器
```

### 5.3 哪些 API 内部已经是 Effect

**你几乎不需要手写 `ctx.effect()`**，因为所有内置注册 API 已经内部使用了它：

| API | 实际注册了什么 | 卸载时自动 |
|-----|--------------|-----------|
| `ctx.on(event, listener)` | 事件监听器 | 移除监听器 |
| `ctx.plugin(child)` | 子插件 | dispose 子插件 |
| `ctx.provide(name, value)` | 服务实现 | 注销服务，通知依赖方 |
| `ctx.tools.register(tool)` | 工具定义 | 注销工具 |
| `ctx.accessor(name, hooks)` | 计算属性 | 移除访问器 |
| `ctx.mixin(source, keys)` | 属性转发 | 移除转发 |

这就是 Cordis "一切都是效果"的含义：**所有注册操作都能在卸载时自动撤销**。

---

## 六、依赖注入：`inject` 系统

### 6.1 声明依赖

```typescript
// 数组形式：仅声明依赖
export const inject = ['tools', 'llm']

// 对象形式：声明依赖 + 传递拦截配置
export const inject = {
  tools: { someOption: true },
  llm: {},
}
```

### 6.2 注入流程

```
ctx.plugin(myPlugin, config)
  → Fiber 构造
    → 解析 inject → 生成 injectMap
    → 为每个注入的 name 将 intercept 合并到子 context
    → _checkImpl(name) 查找已提供的实现
    → _refresh() 计算 epoch
      → 全部满足 → LOADING → 执行 apply()
      → 有缺失 → PENDING（等待，不报错）
```

### 6.3 可选依赖

对于非必须的服务，不声明 `inject`，而是运行时查询：

```typescript
export function apply(ctx: Context) {
  // ctx.get() 不阻塞加载，服务未提供时返回 undefined
  const greeter = ctx.get('greeter')
  console.log(greeter?.greet('maybe') ?? 'no greeter')
}
```

### 6.4 Reactivity：依赖消失时

```
服务 A 提供 'shell'
  插件 B inject: ['shell'] → ACTIVE
  
服务 A 被卸载
  → reflect.notify(['shell'])
    → 检测到插件 B 依赖 'shell'
    → 插件 B._unload() → UNLOADING → DISPOSED
    → 插件 B 的所有 effects 被撤销
    → 插件 B 转入 PENDING

新服务 C 提供 'shell'
  → reflect.notify(['shell'])
    → 插件 B._refresh() → LOADING → ACTIVE
    → 插件 B 的 apply() 重新执行
```

**关键洞察**: 这保证了消费者永远不会持有已失效服务的引用——服务消失后，消费者也自动卸载。

---

## 七、Service 系统：类型安全的服务契约

### 7.1 定义服务

```typescript
import { Service } from '@deepseek-ai/cordis'

// Step 1: 类型声明——通过 declaration merging 扩增 Context 接口
declare module '@deepseek-ai/cordis' {
  interface Context {
    greeter: GreeterService
  }
}

// Step 2: 运行时实现
export class GreeterService extends Service {
  constructor(ctx: Context) {
    super(ctx, 'greeter')  // ← 注册为 ctx.greeter
  }
  
  greet(who: string): string {
    return `Hello, ${who}!`
  }
}
```

**`super(ctx, name)` 做了什么**：
1. 如果类有 `[Service.invoke]` 方法 → 生成**可调用实例**（像 `ctx.logger('name')` 这样可以当函数调用）
2. 设置 `this.ctx` 和 `this.name`
3. 调用 `ctx.reflect.provide(name, this)` → 注册为 effect

### 7.2 关键符号

| 符号 | 用途 |
|------|------|
| `Service.init` | 构造函数后的异步生成器，每个 yield 是早期 disposer |
| `Service.check` | 可用性断言，返回 false 阻止依赖方加载 |
| `Service.config` | 拦截配置的 Phantom 类型参数 |
| `Service.invoke` | 使得服务可调用（如 `ctx.logger('name')`） |
| `Service.resolveConfig` | 合并祖先 context 链上的拦截配置 |

### 7.3 声明合并原理

TypeScript 的 `declare module` + `interface` 合并实现类型安全，**零运行时代价**：

```typescript
// packages/core/tools/src/index.ts
declare module '@deepseek-ai/cordis' {
  interface Context {
    tools: ToolsService   // ← 所有文件都可见
  }
}

// packages/core/agent/src/index.ts
declare module '@deepseek-ai/cordis' {
  interface Context {
    agents: AgentService  // ← 合并到同一个 Context 接口
  }
}

// 最终 ctx 可访问所有服务，且有完整类型提示
ctx.tools   // ToolsService
ctx.agents  // AgentService
ctx.llm     // LlmService
```

同样的模式用于事件声明：

```typescript
declare module '@deepseek-ai/cordis' {
  interface Events {
    'tools/result'(exec: ToolExecution, result: ToolExecutionResult): void
  }
}
// 现在 ctx.on('tools/result', ...) 有完整类型推导
```

---

## 八、事件系统：五种分发模式

### 8.1 五种模式对比

| 模式 | 调用 | 语义 |
|------|------|------|
| **emit** | `ctx.emit(name, ...args)` | 同步广播，不等待返回值 |
| **parallel** | `await ctx.parallel(name, ...args)` | 所有监听器并发执行，等待全部完成 |
| **serial** | `await ctx.serial(name, ...args)` | 顺序执行，遇到非 null/false/undefined 即停 |
| **bail** | `ctx.bail(name, ...args)` | serial 的同步版 |
| **waterfall** | `ctx.waterfall(name, ...args, next)` | 环绕中间件模式，可变换结果或短 路 |

分发模式是事件公共契约的一部分——**不可随意改变**。

### 8.2 Waterfall 详解

Waterfall 是实现**拦截/改写**的核心模式：

```typescript
// 声明
declare module '@deepseek-ai/cordis' {
  interface Events {
    'demo/transform'(input: string, next: () => Promise<string>): Promise<string>
  }
}

// 监听器 1：包装下游结果（后置处理）
ctx.on('demo/transform', async (input, next) => {
  const result = await next()  // 调用下游
  return result.toUpperCase()  // 改写结果
})

// 监听器 2：短 路（前置判定）
ctx.on('demo/transform', async (input, next) => {
  if (input.includes('blocked')) return '** blocked **'  // 不调用 next()
  return next()  // 放行
})

// 发起调用
const result = await ctx.waterfall('demo/transform', 'hello', async () => 'hello')
```

执行顺序：`Listener 1 → next() → Listener 2 → next() → 默认值 → 返回 → Listener 2 返回 → Listener 1 大写化`

**关键规则**: 仅观察的监听器**必须调用 `next()`**；不调用就是故意的短 路。忘记 `next()` 的日志监听器会静默吞掉下游行为。

### 8.3 工具执行管线中的应用

Harness 的工具执行管线充分利用了 waterfall 模式：

```
tools/pre-execute (waterfall)    → 权限、沙箱、审批策略
tools/execute      (waterfall)    → 超时、重试、指标收集
tools/post-execute (waterfall)    → 接受/替换/阻断/富化结果
tools/result       (emit)         → 观察最终结果（只读）
```

每个 waterfall 层都可以拦截、改写或拒绝工具执行。Guard 是**单调的**——只能拒绝，不能重新放行。

---

## 九、组合系统：从配置到运行

### 9.1 三个概念层次

```
Profile (用户可见的 profile 名称)
  └── Bundle (发布单元，包含 cordis.patch.yml + 代码)
       └── Entry  (cordis.yml 中的一行)
```

### 9.2 cordis.yml 格式

```yaml
# 最简形式
- name: './hello.ts'

# 完整形式
- id: greeter              # 稳定 ID（用于 diff + HMR）
  name: './greeter.ts'
  config:                  # 传给插件的配置（支持 schema 校验）
    greeting: !!js process.env.GREETING ?? 'Hello'
  disabled: !!js os.platform() === 'win32'  # 条件禁用

# 分组形式
- id: my-group
  group: true
  isolate: ['shell']       # 组内独立 shell 实例
  entries:
    - name: './shell.ts'
    - name: './consumer.ts'
```

**关键规则**:
- 列表顺序不决定加载顺序 → **依赖（inject）决定顺序**
- `id` 使条目稳定可追踪，HMR 靠它 diff
- `!!js` 表达式在 Loader 中求值

### 9.3 Loader 工作流

```
1. 启动 → 创建 root Context
2. 挂载 Loader 插件
3. Loader 读取 cordis.yml → 构建 EntryTree
4. 遍历条目：
   - import 模块（相对路径或 npm 包）
   - 解包 exports（处理 ESM/CJS 互操作）
   - ctx.plugin(PluginClass, config) → 创建 Fiber
5. 每个 Fiber 根据自己的 inject 等待依赖
6. 依赖就绪 → Fiber 进入 ACTIVE
7. 服务下沉：已注册服务现在对依赖方可见
```

### 9.4 HMR 热更新

```
文件变更被 chokidar 检测
  → HMR 插件分类文件（external/accepted/declined）
  → 清除 ESM loadCache 和 CJS Module._cache
  → 重新 import 模块
  → 原子替换旧插件 fiber：
    1. 旧 fiber.dispose() → UNLOADING → DISPOSED
       → 所有 effects 撤销（监听器、子插件、服务...）
       → 所有依赖方也卸载
    2. 新 fiber 创建 → 加载 → ACTIVE
       → 所有依赖方重新加载
```

---

## 十、完整示例：从零到工具注册

以下示例展示了 Cordis 的完整工作流——对应官方教程第 7 章：

### 10.1 工具插件

```typescript
// greet-tool.ts
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'

export const name = 'greet-tool'
export const inject = ['tools']  // 依赖 tools 服务

export function apply(ctx: Context) {
  // 注册工具（内部是 effect，卸载时自动注销）
  ctx.tools.register(defineTool({
    name: 'greet',
    description: 'Greet the named person.',
    parameters: {
      name: { type: 'string', required: true, description: 'Who to greet' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      return `Hello, ${args.name}!`
    },
  }))
}
```

### 10.2 观察者插件

```typescript
// tool-logger.ts
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-tools'  // 仅类型导入（声明合并）

export const name = 'tool-logger'
export const inject = ['tools']

export function apply(ctx: Context) {
  // 监听工具结果事件（内部是 effect，卸载时自动移除）
  ctx.on('tools/result', (exec, result) => {
    console.log(`[tool-logger] ${exec.name} -> ${result.content}`)
  })
}
```

### 10.3 组合配置

```yaml
# cordis.yml
- name: '@deepseek-ai/dsh-system-prompt'  # tools 依赖的 systemPrompt
- name: '@deepseek-ai/dsh-tools'           # tools 服务本身
- name: './tool-logger.ts'
- name: './greet-tool.ts'
```

### 10.4 发生了什么

```
1. Loader 创建 4 个 Entry → 创建 4 个 Fiber
2. dsh-tools 的 inject 包含 'systemPrompt'
   → PENDING 直到 dsh-system-prompt 就绪
3. dsh-system-prompt 无依赖 → ACTIVE
4. dsh-tools 的依赖满足 → ACTIVE → ctx.tools 可用
5. tool-logger + greet-tool 的 inject: ['tools'] 满足 → ACTIVE
6. greet-tool.apply() 注册 'greet' 工具
7. tool-logger.apply() 注册 'tools/result' 监听器

→ 两个插件互不知道对方存在，通过 tools 服务和事件关联
```

---

## 十一、Cordis vs Seagull 架构对比

| 维度 | Cordis (DeepSeek Harness) | Nest.js DI (Seagull) |
|------|--------------------------|----------------------|
| **DI 方式** | Proxy 动态解析 + Context 原型链 | 装饰器 + 反射元数据 + 构造器注入 |
| **生命周期** | Fiber 状态机 + Effect 自动 cleanup | Module/Provider 的 onModuleInit/onModuleDestroy |
| **服务注册** | `ctx.provide()` 或 `Service` 基类 | `@Injectable()` + `providers` 数组 |
| **依赖解析** | 响应式（服务变化时自动卸载/重载依赖方） | 启动时一次性解析 |
| **事件通信** | 类型化的 5 种分发模式（emit/waterfall/...） | EventEmitter 或自定义 EventBus |
| **插件热替换** | HMR 原生支持（Fiber 卸载→重载） | 不支持，需重启进程 |
| **组合方式** | YAML 配置 + Loader 动态组装 | 静态 `imports` + `providers` 数组 |
| **作用域隔离** | `ctx.isolate()` 创建独立服务实例 | Module 级隔离，无运行时实例化 |
| **类型安全** | 声明合并（零运行时代价） | 依赖 `@Inject()` token |
| **可逆性保证** | Effect 系统自动保证 | 需手动实现 `onModuleDestroy` |

### 关键洞察

**Cordis 的"一切都是插件"**意味着：
- LLM 适配器是一个插件
- 工具注册表是一个插件
- Agent 循环是一个插件
- 会话日志是一个插件
- 甚至 HMR 本身也是一个插件

**没有特权核心需要补丁**。要扩展系统，挂载一个新插件即可。注册都是 effect，卸载时自动清理。这种极致的可组合性是 Cordis 与 Nest.js 等传统 DI 框架最本质的区别。

---

## 十二、可借鉴的设计思想

### 12.1 Effect 驱动的自动清理

Nest.js 需要手动在 `onModuleDestroy` 中清理资源。Cordis 的 effect 系统自动管理，不会遗漏。可考虑在 Seagull 的工具执行服务中引入类似机制。

### 12.2 响应式依赖

Cordis 的 `inject` 是持续追踪的——服务提供者被替换时，依赖方自动重新绑定。Nest.js 的 DI 是一次性的。这在热更新场景下极为有用。

### 12.3 Waterfall 管道

Waterfall 提供了一种优雅的拦截模式：每个监听器可以选择放行、改写或短呼。这比传统的中间件模型更灵活，因为监听器可以**同时做前置和后置处理**。

### 12.4 声明合并的类型安全

零运行时开销的类型扩展方式——通过 `declare module` 扩增 `Context` 和 `Events` 接口，所有插件自动获得类型提示。

### 12.5 配置驱动的组合

`cordis.yml` 是应用的声明式描述。条目由 `id` 稳定追踪，HMR 靠它实现精确 diff。Seagull 的 Nest.js 模块组合是代码硬编码的，难以做动态编排。