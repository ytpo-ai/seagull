# Rock 管理 UI 描述

> 关联产品文档：`docs/product/CONNECTOR_CLIENT_AND_GATEWAY.md`（ConnectorClient / ConnectorGateway）
> 状态：⚠️ 待确认
> 通用规则：`docs/rules/UI.md`（权威）· `docs/guide/FRONTEND_GUIDELINE.md`

---

## 1. 背景与目标

Rock 是员工本地工作台（ConnectorClient），每个实例以一个「员工级 connector key」标识，绑定一台机器与一个员工。运营/管理员需要在 Seagull 侧一眼看清：

- 当前有哪些 Rock、各属于谁、跑在哪些机器上（名称 + IP）；
- 哪些在线、哪些离线（心跳）；
- 哪些正在执行任务、正在执行几个任务。

核心诉求是**可观测 / 可巡检**，不是数据录入。页面定位为**只读监控**，以**卡片**形式呈现每个 Rock 实例（机器「名片」），配合自动刷新。

---

## 2. 页面定位与入口

| 项 | 值 |
|----|----|
| 路由 | `/rock-management` |
| 菜单位置 | 侧边栏「任务管理」分组 → 新增子项「Rock 管理」（排在「任务队列」之后） |
| 页面类型 | 只读监控页（卡片形态） |
| 权限 | 管理员视角（展示全部员工的 Rock，与「任务管理」同属系统管理区） |

侧边栏结构：

```
任务管理
  ├─ 任务队列   /work-queue
  └─ Rock 管理  /rock-management   ← 新增
```

---

## 3. 页面结构（自上而下）

```
标题区：标题「Rock 管理」 + 一行 muted 描述（员工本地工作台在线/执行状态巡检）
   ↓
工具条：
   左侧：搜索框（按名称 / IP）+ 筛选（在线状态 · 执行状态 · 所属员工）+ 排序（最近心跳 / 创建时间）
   右侧：自动刷新开关 + 手动刷新按钮
   ↓
主体：卡片网格（每个 Rock 一张机器名片）
   ↓
分页条（底部）
   ↓
四态覆盖：加载态 / 空态 / 错误态（含重试）/ 权限态
```

---

## 4. 卡片设计（Card）

### 4.1 形态决策

**Card**（对照 `docs/rules/UI.md` §2）：Rock 是「机器/名片类」对象——每台机器有名称、状态、归属、IP 多维信息，需要「完整地看一个对象本身」，符合「成员 / 名片类（头像、角色、多维信息）→ 卡片」的判断。

> 注意规避 §2 反模式：**不是「伪卡片」**（把一行表格竖着排）。卡片用「名片头 + 信息区 + 底部操作」的真实名片结构承载，信息分主次。

### 4.2 卡片结构（单卡线框）

```
┌──────────────────────────────────────────┐
│  [工作台图标]  MacBook-Pro-van      ● 在线  │   ← 名片头：name + 在线状态
│──────────────────────────────────────────│
│  所属员工    👤 van                        │   ← 信息区：归属
│  IP          🖥 192.168.1.23              │   ← 信息区：IP（mono）
│  执行状态    [执行中] · 2 个任务           │   ← 信息区：执行状态 + 数量
│──────────────────────────────────────────│
│  12 秒前心跳                          →   │   ← 底部：最近心跳 + 详情入口
└──────────────────────────────────────────┘
```

### 4.3 卡片字段明细

| 区块 | 字段 | 展示规则 | 说明 |
|------|------|----------|------|
| 名片头 | `name` | 工作台图标 + `name`（截断省略） | 主标识。**禁止显示 `clientId`** |
| 名片头 | `online` | 右上角状态点 + Badge「在线 / 离线」 | 语义色见 4.4 |
| 信息区 | `employeeName` | 员工图标 + 姓名 | 归属（UI.md §5.1.6）；无则「—」 |
| 信息区 | `ipAddress` | 网络图标 + `font-mono` | 无则「—」 |
| 信息区 | `executing` / `executingTaskCount` | Badge「执行中 / 空闲」+ 数字徽标（如「2 个任务」） | `count > 0` 即「执行中」 |
| 底部 | `lastHeartbeatAt` | 相对时间（如「12 秒前」），`title` 悬停显示绝对时间 | 无则「从未」 |

整卡可点击 → 打开详情抽屉（§5）。底部 `chevron` 图标暗示可点开，不作为独立元素。

### 4.4 状态语义色（UI.md §5.6 / §7.5，语义色，禁硬编码）

| 状态 | 文案 | 语义色 | 说明 |
|------|------|--------|------|
| 在线 | 在线 | 绿（success）| 圆点 + 文案 |
| 离线 | 离线 | 灰（muted）| 圆点 + 文案 |
| 执行中 | 执行中 | 蓝（info / primary）| 正在执行 ≥1 个任务 |
| 空闲 | 空闲 | 灰（muted）| 当前无执行中任务 |

> 状态一律走统一 `Badge` 组件 + 语义 token，不写死浅色值，暗色主题可用。

### 4.5 卡片网格

- 响应式网格：`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4`。
- 窄屏单列；保证卡片信息不拥挤。

---

## 5. 详情抽屉（Sheet）

点击卡片打开右侧抽屉（UI.md §3：需对照列表/网格上下文查看详情 → 抽屉）。内容两个区块：

### 5.1 基础信息

| 字段 | 展示 |
|------|------|
| 名称 | `name` |
| 员工 | `employeeName` |
| IP | `ipAddress`（mono） |
| 在线状态 | 同 4.4 Badge |
| 执行状态 / 执行中任务数 | 同 4.4 + 数字 |
| 最近心跳 | `lastHeartbeatAt`（绝对时间） |
| 最近活动 | `lastSeenAt`（绝对时间） |
| Key 前缀 | `keyPrefix`（mono，脱敏） |
| 创建时间 | `createdAt`（绝对时间） |
| 状态 | `isActive` → 「有效 / 已吊销」Badge |

`clientId` 仅在抽屉底部以次要文案（`text-muted-foreground` + mono）呈现，用于问题定位，不作为主标识。

### 5.2 执行中任务

列出该 Rock 当前 `status: active` 的任务会话：

| 列 | 字段 |
|----|------|
| 任务 | `task.title`（无则回退 `task.id`，次要以 mono 展示 id） |
| 执行 Bot | `agentBotName`（显示 name，禁止显示裸 id） |
| 开始时间 | `startedAt`（绝对时间） |

- 空态：「当前无执行中任务」。
- 是否可点击跳转到「任务队列」详情：**首版不做**，留待后续（§9）。

---

## 6. 交互设计

### 6.1 自动刷新

- 观测页支持**自动刷新**：默认开启，间隔 15s（常量实现，后续可配置）。
- 走 react-query 的 `refetchInterval`（服务端状态统一查询层，UI.md §6）。
- 工具条提供「自动刷新」开关 + 「手动刷新」按钮（`ArrowPathIcon`）。

### 6.2 搜索 / 筛选 / 排序（UI.md §5.5.20）

| 能力 | 字段 | 形态 |
|------|------|------|
| 搜索 | `name` / `ipAddress` | 输入框（`Input`），后端 `q` 模糊匹配 |
| 筛选 | 在线状态 | 下拉：全部 / 在线 / 离线 |
| 筛选 | 执行状态 | 下拉：全部 / 执行中 / 空闲 |
| 筛选 | 所属员工 | 下拉：全部 + 员工列表（显示 `name`，禁止显示 id） |
| 排序 | `lastHeartbeatAt` / `createdAt` | 下拉 |

> 下拉一律有「全部」默认项，选项按业务顺序排序（UI.md §5.2.10）。

### 6.3 分页

- 服务端分页（`page` / `pageSize`），底部渲染分页控件（UI.md §5.5.19）。
- Rock 数量通常较少，但**仍走统一分页**，不为「量少」写死一页拉满。

### 6.4 四态覆盖（UI.md §5.4）

| 态 | 展示 |
|----|------|
| 加载 | 「加载中…」骨架 / 文案 |
| 空列表 | 「暂无 Rock，请在个人中心生成 connector key 并完成 Rock 接入。」（给引导，非仅「暂无数据」） |
| 错误 | 错误信息 + 「重试」按钮 |
| 权限 | 非管理员访问 → 明确提示无权限，禁止空白页 |

---

## 7. 视觉与文案规范（对齐 UI.md §7）

- 页面根容器 `space-y-6`；标题区 `text-xl font-semibold` + `text-sm text-muted-foreground` 描述。
- 卡片复用统一卡片结构，禁止自造卡片 div（UI.md §7.3）；`name` 等主信息突出，时间/IP 等辅助信息次要呈现。
- 复用 `src/components/ui/` 的 `Badge / Button / Input / Select / Sheet`，禁止手写原生控件拼界面（UI.md §5.2.9）。
- 文案全中文：状态枚举（online/executing）映射为中文标签，禁止直接上屏英文枚举（UI.md §5.1.2）。
- 时间格式化：相对时间 + 悬停绝对时间；禁止直接显示 ISO / unix（UI.md §5.1.3）。

---

## 8. 数据契约（草案，以 requirement 开发文档为准）

### 8.1 列表接口

```
GET /connectors/clients/all?page=&pageSize=&q=&online=&executing=&employeeId=
→ { items: RockInfo[], total, page, pageSize }
```

```ts
interface RockInfo {
  clientId: string
  employeeId: string
  employeeName: string
  name: string
  keyPrefix: string
  ipAddress?: string
  online: boolean
  lastHeartbeatAt?: string   // ISO
  lastSeenAt?: string        // ISO
  createdAt?: string         // ISO
  isActive: boolean
  executingTaskCount: number
}
```

> 列表不返回 `executingTasks` 明细（UI 规范 §6.1：列表链路不加载正文），明细由详情抽屉单独获取。

### 8.2 详情接口（抽屉）

```
GET /connectors/clients/:clientId
→ RockInfo & { executingTasks: ExecutingTask[] }
```

```ts
interface ExecutingTask {
  taskId: string
  title: string
  agentBotId: string
  agentBotName: string
  startedAt: string   // ISO
}
```

> `executingTaskCount` / `executingTasks` 由后端聚合 `connector_sessions`（`connectorType='rock'` 且 `status='active'`，按 `connectorClientId` 分组）计算；`online` 由 `lastHeartbeatAt` 与在线窗口阈值推导。具体字段与鉴权见 requirement 开发文档。

---

## 9. 边界与后续（Deferred）

- **本界面负责**：只读展示 Rock 机器名片（名称/IP/在线/执行状态/执行数/归属/最近心跳）。
- **本界面不负责**：吊销 key / 强制下线等写操作（吊销仍在「个人中心」）。
- **Deferred**：
  - 执行中任务列表首版纯展示，跳转「任务队列」详情留待后续。
  - 员工级视图（「只看自己的 Rock」）如需支持，作为后续在筛选/权限层补充。
  - 在线阈值 / 自动刷新间隔先以常量实现，后续可做可配置项。
