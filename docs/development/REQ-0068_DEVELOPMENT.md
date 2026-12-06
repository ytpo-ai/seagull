# 开发记录：REQ-0068（WorkQueue.tsx 全面重写）

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0068_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

WorkQueue.tsx 从「早期手写阶段」收敛为设计系统落地：服务端数据切 react-query（useQuery + invalidateQueries），建立 `components/ui/`（Sheet/Badge/Button/Input/Select/Textarea），5 个 modal 全部改右侧抽屉 Sheet，状态/类型/结果用语义 Badge，补分页/搜索/排序/空态引导/历史本地化，并把全部原生控件替换为统一组件、全部硬编码色值替换为语义 token。

## 2. 代码改动点

### Seagull 后端

| 文件 | 改动 |
|---|---|
| `modules/work-queue/work-queue.service.ts` | `list` 增 `search`（标题模糊）/`sortBy`/`sortDir` |
| `modules/work-queue/work-queue.controller.ts` | list query 增 search/sortBy/sortDir |
| `modules/work-queue/contracts/work-item.types.ts` | `ListWorkItemsFilter` 增 search/sortBy/sortDir |

### Seagull 前端

| 文件 | 改动 |
|---|---|
| `components/ui/*` | 新增 Sheet/Badge/Button/Input/Select/Textarea（headless 封装，语义 token） |
| `services/workQueueService.ts` | list 增 search/sortBy/sortDir；`WorkItemHistoryEntry` 增 reason |
| `pages/WorkQueue.tsx` | react-query 列表/名称映射；分页/搜索/排序/空态；5 modal → Sheet；历史 action 中文化 + from→to 姓名映射 + reason 展示；原生控件 → 组件 |

### 基建（语义 token）

| 文件 | 改动 |
|---|---|
| `src/index.css` | 新增 `--background/--foreground/--muted/--border/--primary/--destructive/--success/--warning/--info`（RGB 三元组）+ `.dark` 暗色 |
| `tailwind.config.js` | 语义色映射 + `darkMode: 'class'`（primary 保留 50-900 色阶兼容旧页面） |

## 3. 验证

- 后端 `work-queue.service.spec.ts` 28 测试通过。
- 前端 `tsc --noEmit` 通过、`vite build` 通过。

## 4. 踩坑记录

- react-query 批量替换时 `load()` 因缩进不一致漏改（`handleDelete` 6 空格 vs 其它 8 空格），`replace_all` 匹配固定缩进字符串导致遗漏，需用无缩进锚点或逐处确认。
- Tailwind 语义 token 若用十六进制变量，`bg-primary/90` 等透明度修饰符失效；改为 `rgb(var(--x) / <alpha-value>)`（shadcn 标准写法）才支持透明度。

## 5. 关联 Fix

（暂无）
