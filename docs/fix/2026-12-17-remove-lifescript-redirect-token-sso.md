# Fix：移除 LifeScript / 通用 redirect-token 跳转登录（SSO）

## 1. 基本信息

- 标题：移除 LifeScript / 通用 redirect-token 跳转登录（SSO）
- 日期：2026-12-17
- 负责人：lead
- 关联 Requirement：无（能力下线，非既有 bug 修复）
- 所属 Feature：[LIFE_SCRIPT](../feature/LIFE_SCRIPT.md)
- 所属项目：Seagull
- 内部编号：2026-12-17-remove-lifescript-redirect-token-sso
- Agent Name：lead
- Agent Session：session-bd998f21-7f61-4ea4-ba94-be09ae39f9e7
- 关联 Commit：`a0d7e6f7` refactor(auth): remove LifeScript/generic redirect-token SSO jump-login
- 是否落盘（用户确认）：是（用户直接下达移除指令，按协议落盘追溯）

## 2. 问题现象

- 用户侧表现：Seagull 管理台仍保留「跳转 LifeScript 管理台并免登录」的 SSO 能力（redirect-token 签发链路），而 LifeScript 管理台已改为本地邮箱+密码登录，不再消费该 token。
- 触发条件：Seagull 员工点击 LifeScript 入口 / 项目 externalLink 时，前端调用 `POST /api/auth/issue-redirect-token` 或 `/api/auth/issue-generic-redirect-token` 签发一次性 token。
- 影响范围：Seagull Auth 模块、Gateway 前的 legacy 鉴权、前端项目/侧边栏跳转。
- 严重程度：低（能力已无消费方，属冗余下线）。

## 3. 根因分析

- 直接原因：LifeScript 外部接入先后改为 Project API Key（`sk-proj-*`）与本地登录，「跳转登录」这一 SSO 机制失去消费方。
- 深层原因：redirect-token 签发能力（`issue-redirect-token` / `issue-generic-redirect-token`）及其环境变量随 LifeScript 集成一并残留。
- 相关模块/文件：
  - `app/backend/src/modules/auth/auth.service.ts` / `auth.controller.ts`
  - `app/frontend/src/services/authService.ts` / `pages/ProjectList.tsx` / `pages/ProjectDetail.tsx`
  - `app/backend/.env.example` / `app/frontend/.env.example`

## 4. 修复动作

- 修复方案：彻底移除 redirect-token 签发与前端跳转登录，项目 `externalLink` 退化为纯链接打开（不带 token）。
- 代码改动点：
  - 后端删除 `generateLifeScriptRedirectToken` / `generateGenericRedirectToken` 方法、`RedirectTokenResponse` 接口、`lifeScriptRedirectToken*` 配置字段、两个签发端点及对应单测。
  - 前端删除 `generateLifeScriptRedirectToken` / `generateGenericRedirectToken` 服务方法与 `LifeScriptRedirectTokenResponse` 接口；`ProjectList` / `ProjectDetail` 的 externalLink 改为 `window.open(externalLink)`。
- 兼容性处理：保留 Gateway `/api/life-script/*` 代理路由与 `LIFE_SCRIPT_BASE_URL`（独立于跳转登录，仍服务于 LifeScript 管理台/C 端 API 代理）。

## 5. 验证结果

- 验证步骤：全仓 grep 确认无 `issue-redirect-token` / `issue-generic-redirect-token` / `generateLifeScriptRedirectToken` / `generateGenericRedirectToken` / `LIFE_SCRIPT_REDIRECT_TOKEN_*` / `VITE_LIFE_SCRIPT_ADMIN_URL` 残留引用。
- 验证结论：通过（引用清理完毕）。
- 测试与检查：worktree 未安装 node_modules，未运行自动化测试/构建；改动为纯删除，已逐文件核对 import 引用（`crypto`、`NotFoundException`、`BadRequestException`、`HttpException`、`HttpStatus` 均有其余使用点，未产生孤立 import）。

## 6. 风险与后续

- 已知风险：LifeScript 管理台若仍调用 Seagull 的 redirect-token 端点将 404（已由 LifeScript 侧「本地登录」任务协同下线）。
- 后续优化：Redis 中历史 `redirect:life-script:*` / `redirect:generic:*` / `redirect:rate:*` 残留 key 可择期清理。
- 是否需要补充功能文档/API文档：否（feature / DEPLOYMENT / 技术设计文档已同步更新）。
