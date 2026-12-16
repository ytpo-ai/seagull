# Plan: PROJECT_CARD_BOT_ALIGN_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0300 |
| 所属 Feature | —（foundation/project，功能文档待完善） |
| 所属项目 | Seagull |
| Agent Name | lead（bot B0005 产品技术Leader） |
| Agent Session | session-5c02f296-042f-48f0-96d9-c416cac03df9 |
| 关联 Commit | `ac0cdbe3 docs(plan): PLAN-0300 项目卡片对齐 Bot 卡片 + 详情页 Agent→Bot（plan + REQ-0238）` |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-12-16 |

## 2. 背景

Seagull 前端「项目」卡片（`app/frontend/src/pages/ProjectList.tsx`）当前是普通卡片，与「Bot」卡片（`app/frontend/src/components/agents/AgentCard.tsx`）的 header/footer 结构差异较大，视觉不统一。需要将项目卡片对齐 Bot 卡片设计；同时项目详情页（`ProjectDetail.tsx`）仍大量使用「Agent」文案，需统一为「Bot」。

## 3. 目标

1. 项目卡片改为 header / body / footer 三段结构，对齐 Bot 卡片（`AgentCard`）。
2. 项目详情页用户可见的「Agent / Agents」文案统一为「Bot / Bots」。

## 4. 执行步骤

1. 后端 `projects.service.ts` 为项目列表响应补充 `botCount`（bot 数量）。
2. 前端 `types/index.ts` 为 `Project` 增加可选字段 `botCount`。
3. 前端 `ProjectList.tsx` 重写卡片结构（header/body/footer）+ 引入当前用户角色查询。
4. 前端 `ProjectDetail.tsx` 用户可见文案 Agent → Bot。
5. 自测验收（列表卡片展示 + 详情文案）。

## 5. 文件级实施指导

### 5.1 后端：`app/backend/src/modules/projects/projects.service.ts`

1. `ProjectResponse` 接口（约 L24-36）新增字段：
   ```ts
   export interface ProjectResponse {
     // ...现有字段
     botCount?: number;
   }
   ```
2. `getAllProjects`（约 L167-174）在返回前按 `projectId` 聚合 bot 数：
   ```ts
   async getAllProjects(userContext: GatewayUserContext | null): Promise<ProjectResponse[]> {
     const accessibleIds = await this.getAccessibleProjectIds(userContext);
     const projects = await this.projectModel
       .find({ _id: { $in: accessibleIds } })
       .sort({ createdAt: -1 })
       .exec();
     const botCountByProject = await this.countBotsByProject();
     return projects.map((p) => ({
       ...this.toProjectResponse(p),
       botCount: botCountByProject.get(p.id) || 0,
     }));
   }
   ```
3. 新增私有 helper（放在 `toProjectResponse` 附近，复用已注入的 `agentClientService`）：
   ```ts
   private async countBotsByProject(): Promise<Map<string, number>> {
     const map = new Map<string, number>();
     try {
       const agents = await this.agentClientService.getAllAgents();
       for (const agent of agents) {
         if (agent.projectId) {
           map.set(agent.projectId, (map.get(agent.projectId) || 0) + 1);
         }
       }
     } catch (err) {
       this.logger.warn(`[project_bot_count_failed] ${err instanceof Error ? err.message : 'unknown'}`);
     }
     return map;
   }
   ```
   - 说明：`agentClientService.getAllAgents()` 无 filter 会翻页拉全量 bot（已实现），只需一次调用；`Agent` 类型含 `projectId`。
   - `toProjectResponse` 无需改动（`botCount` 仅在列表接口注入，单条详情走 `getProject` 不返回该字段）。

**验收**：`GET /projects`（列表）返回项含 `botCount`，值等于该项目 `projectId` 对应的 bot 数量；agents 服务不可用时不抛错、`botCount` 为 `0`。

### 5.2 前端类型：`app/frontend/src/types/index.ts`

`Project` 接口（约 L332-344）新增：
```ts
botCount?: number;
```

### 5.3 前端卡片：`app/frontend/src/pages/ProjectList.tsx`

1. 新增导入（`@heroicons/react/24/outline`）：`CommandLineIcon`、`UserIcon`。
2. 新增查询当前用户：
   ```ts
   const { data: currentUser } = useQuery('current-user', () => authService.getCurrentUser());
   ```
3. 角色判定（map 内联计算即可，无需抽函数）：
   ```ts
   const roleLabel = project.adminIds?.includes(currentUser?.id ?? '')
     ? '管理员'
     : project.memberIds?.includes(currentUser?.id ?? '')
       ? '成员'
       : '非成员';
   ```
4. 重写卡片 JSX（对齐 `AgentCard` 的 header/footer）：

   ```tsx
   <div className="rounded-xl border border-border bg-card shadow-sm transition hover:shadow-md">
     {/* header：左 slug，右状态 */}
     <div className="flex items-center justify-between gap-3 rounded-t-xl border-b border-border bg-muted/40 px-5 py-2.5">
       <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">
         {project.slug || '—'}
       </span>
       <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
         project.isActive ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'
       }`}>
         {project.isActive ? '活跃' : '已禁用'}
       </span>
     </div>

     <div className="p-5">
       {/* 名称 + 描述 */}
       <div className="flex min-w-0 items-center gap-3">
         <div className="h-10 w-10 shrink-0 rounded-lg bg-primary/10 flex items-center justify-center">
           <FolderIcon className="h-5 w-5 text-primary" />
         </div>
         <div className="min-w-0">
           <h3 className="font-semibold text-foreground truncate">{project.name}</h3>
           {project.description && (
             <p className="text-xs text-muted-foreground mt-0.5 truncate">{project.description}</p>
           )}
         </div>
       </div>

       {/* 信息行：成员数 + bot 数（+ 本地目录若有） */}
       <div className="mt-3 flex flex-wrap gap-2">
         <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
           <UserGroupIcon className="h-3 w-3" />
           {project.adminIds?.length || 0} 位管理员 + {project.memberIds?.length || 0} 位成员
         </span>
         <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
           <CommandLineIcon className="h-3 w-3" />
           Bot {project.botCount ?? 0}
         </span>
         {project.localDirectory && (
           <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
             <MapPinIcon className="h-3 w-3" />
             <span className="truncate max-w-[120px]">{project.localDirectory}</span>
           </span>
         )}
       </div>

       {/* footer：左角色，右外部链接（无则不显示） */}
       <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2">
         <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
           <UserIcon className="h-3.5 w-3.5 shrink-0" />
           <span className="truncate">{roleLabel}</span>
         </span>
         {project.externalLink && (
           <button
             onClick={(e) => handleExternalLinkClick(e, project.externalLink!)}
             className="inline-flex shrink-0 items-center gap-1 text-xs text-primary hover:underline"
             title={`打开外部链接: ${project.externalLink}`}
           >
             <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
             外部链接
           </button>
         )}
       </div>
     </div>
   </div>
   ```

5. 删除旧卡片底部「状态 badge + 创建时间」块（原 L191-200）——状态已上移到 header，创建时间按最新需求从卡片移除。
6. 顶部副标题「管理项目空间，分配 Agent 和 API Key」（L98）**不改**（本次「Agent→Bot」范围仅限项目详情页）。

**口径确认**：
- 「n 位管理员 + n 位成员」：管理员 = `adminIds.length`，成员 = `memberIds.length`（memberIds 已含管理员，与详情页「n 位成员」口径一致）。
- 外部链接：`externalLink` 为空则 footer 右侧不渲染任何内容。

### 5.4 前端详情页：`app/frontend/src/pages/ProjectDetail.tsx`

将**用户可见文案**中的 `Agent` → `Bot`、`Agents` → `Bots`，覆盖以下位置（不重命名代码标识符/函数名/类型名）：

| 位置（约 L） | 现状 → 改后 |
|---|---|
| L376-378 header 统计 | `{projectAgents?.length \|\| 0} 个 Agent` → `个 Bot` |
| L395 tab 标签 | `` `Agents (${projectAgents?.length \|\| 0})` `` → `` `Bots (${...})` `` |
| L478 h3 | `项目 Agents` → `项目 Bots` |
| L480-481 按钮 | `添加 Agent` → `添加 Bot` |
| L485-487 说明 | `将 Agent 分配到项目后，Agent 将归属于此项目空间。移除后 Agent 变为全局 Agent。` → 三个 `Agent` 均改为 `Bot` |
| L496 空态 | `暂无 Agent，点击右上角「添加 Agent」分配` → `Bot` |
| L544 aria-label | `` `移除 Agent ${agent.name}` `` → `Bot` |
| L178 toast | `已从项目移除 Agent` → `Bot` |
| L192 toast | `已更新 Agent 项目角色` → `Bot` |
| L703 弹窗标题 | `添加 Agent 到项目` → `添加 Bot 到项目` |
| L710 placeholder | `搜索 Agent...` → `搜索 Bot...` |
| L722-723 空态 | `未找到匹配的 Agent` / `没有可添加的 Agent` → `Bot` |
| L925/929-930 移除确认 | `移除 Agent` 标题 + `移除后 Agent 变为全局 Agent。` → `Bot` |
| L669 API Key 行 | `{key.agentIds.length} 个 Agent 可访问` → `个 Bot 可访问` |

**不改**：`Agent` 类型导入、`agentService`、`projectService.getProjectAgents/assignAgent/removeAgent/setAgentProjectRole`、`AgentBusinessRole`、变量名 `projectAgents/allAgents/agentSearch` 等。

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0238 | 项目卡片对齐 Bot 卡片 + 详情页 Agent→Bot | [链接](../requirement/REQ-0238_PROJECT_CARD_BOT_ALIGN.md) | draft |

## 7. 关键影响点

- **后端**：`projects.service.ts`（`ProjectResponse` + `getAllProjects` + 新增 `countBotsByProject` helper）。
- **前端**：`types/index.ts`、`pages/ProjectList.tsx`、`pages/ProjectDetail.tsx`。
- **数据库**：无。
- **API**：`GET /projects` 响应新增可选字段 `botCount`（向后兼容）。
- **文档**：`docs/plan/_INDEX.md`、`docs/requirement/_INDEX.md`（本次已登记）。

## 8. 风险与依赖

- `countBotsByProject` 每次列表请求额外调用一次 agents 服务 `getAllAgents`（已实现翻页拉全量）；已 try/catch 兜底，agents 不可用时不阻塞项目列表。
- `Project` 类型新增字段为可选，老接口不返回时前端 `?? 0` 兜底。
- 前端 `getCurrentUser()` 依赖 `/auth/me`，未登录/失败时 `currentUser` 为 null → 角色显示「非成员」（可接受）。

## 9. 备注

- 创建时间已按最新需求从卡片 footer 移除（不再展示）。
- 「Agent→Bot」范围仅限项目详情页 `ProjectDetail.tsx`；列表页副标题不在本次范围内。
