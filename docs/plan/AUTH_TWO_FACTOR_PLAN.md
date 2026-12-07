# Plan: Google Authenticator 二次验证（2FA）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0286 |
| 所属 Feature | [gateway/auth（认证授权）](../feature/GATEWAY_AUTH.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-a41ef27a-ac55-4453-9c01-df00db9bf52a |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-12-07 |

## 2. 背景

系统当前仅用「邮箱 + 密码」登录（`POST /api/auth/login` → `AuthService.login()`），密码验证通过即签发 7 天 JWT，存在被暴力破解的风险。需引入 Google Authenticator（TOTP）二次验证：

1. 系统管理员可在「系统管理」中开启「必须二次验证」（全局开关）；
2. 用户可在「个人中心」完成 Google Authenticator 绑定；
3. 登录页在密码校验通过后要求输入 6 位 TOTP 动态码；默认 3 次免费尝试，第 4 次起每输错一次锁定时间递增 1 分钟。

## 3. 目标

- 员工账号可绑定/解绑 TOTP（Google Authenticator 兼容，RFC 6238）。
- 管理员可全局开关「必须二次验证」；开启后未绑定用户**强制绑定**后才能进入系统。
- 登录流程支持两步（密码 → OTP 码），并对 OTP 码校验实施递增锁定。
- 向后兼容：未开启强制且用户未绑定时，登录行为与现状完全一致。

## 4. 执行步骤

1. [ ] 后端基础设施：新增 TOTP 工具 `totp.util.ts`（RFC 6238/4226 + base32）+ 单测；新增 `system-setting.schema.ts`（键值集合）+ `system-settings` 模块（GET/PUT，admin 门禁）。
2. [ ] 后端认证改造：`employee.schema.ts` 增加 `mfaSecret`/`mfaEnabled`；`auth.service.ts` 改造 `login()` 为两步 + `loginMfa()`（含递增锁定）+ 绑定/解绑；`auth.controller.ts` 新增端点；`auth.module.ts`/`app.module.ts` 注册。
3. [ ] 网关：`gateway-auth.guard.ts` 白名单 `/api/auth/login/mfa`；`isAdminMutation` 增加 `/api/system-settings` 写拦截。
4. [ ] 后端测试：`auth.service.spec.ts` 补 TOTP 校验/锁定/绑定用例；`totp.util.spec.ts` 用 RFC 测试向量。
5. [ ] 前端认证：`authService.ts` 两步登录 + MFA 方法；`Login.tsx` 两步流程（密码 → OTP / 强制绑定）。
6. [ ] 前端页面：`PersonalCenter.tsx` 绑定区（QR + 密钥 + 确认 + 解绑）；新增 `SystemSettings.tsx` + 路由 + 菜单；`Layout.tsx` 强制绑定阻塞弹窗；引入 `qrcode.react`。
7. [ ] 文档与验收：更新 feature/plan/requirement/technical 文档与 API 文档；前端 lint/build、后端 lint/typecheck/test 通过。

## 5. 文件级实施指导

> development 在独立 session 执行，不带 plan 会话上下文；本表给出逐文件改动点、数据结构/接口契约与验收点，development 无需重读代码即可开工。详细契约见 [技术设计](../technical/AUTH_MFA_TECHNICAL_DESIGN.md)。

### 5.1 后端

| 文件（新增/修改） | 改动要点 | 关键数据结构 / 接口契约 | 验收点 |
|---|---|---|---|
| `shared/utils/totp.util.ts`（新增） | 用 Node `crypto` 实现 `generateTotpSecret()`、`buildOtpauthUrl()`、`verifyTotp()`、`base32Encode/Decode` | `generateTotpSecret(): string`（20 字节→base32）；`verifyTotp(secret, code, { window=1 }): boolean`（30s 步长，6 位，±1 窗口） | RFC 6238 测试向量通过 |
| `shared/utils/totp.util.spec.ts`（新增） | RFC 4226/6238 向量 | 固定 secret + 固定 counter → 已知 code | `ts-jest` 通过 |
| `shared/schemas/employee.schema.ts`（修改） | 增加 2FA 字段 | `mfaSecret?: string`、`mfaEnabled?: boolean`（均 `@Prop()` 可选） | 字段落库、`toProfile` 透出 `mfaEnabled` |
| `shared/schemas/system-setting.schema.ts`（新增） | 键值集合 | `key`（unique）+ `value`（Mixed/JSON）+ timestamps，collection `system_settings` | 唯一索引生效 |
| `modules/system-settings/`（新增） | `system-setting.module.ts` + `system-setting.service.ts` + `system-setting.controller.ts` | `GET /system-settings`、`PUT /system-settings`（body `{ requireMfa: boolean }`）；`getBool(key)`/`setValue(key, value)` | admin 才能写（网关 403），读返回 `{ requireMfa }` |
| `modules/auth/auth.service.ts`（修改） | `login()` 两步化；新增 `loginMfa()`、`generateMfa()`、`confirmMfa()`、`disableMfa()`；注入 `SystemSettingService` + `RedisService` | 见 §5.3 契约 | 未绑定+未强制时仍直发 JWT；强制/已绑定时返回 `mfaToken` |
| `modules/auth/auth.controller.ts`（修改） | 新增 `POST /auth/login/mfa`、`POST /auth/mfa/generate`、`POST /auth/mfa/confirm`、`POST /auth/mfa/disable` | 见 §5.3 契约 | 各端点状态码/错误文案正确 |
| `modules/auth/auth.module.ts`（修改） | import `SystemSettingModule` + `MongooseModule.forFeature` 增 `SystemSetting` | — | 依赖注入不报错 |
| `app.module.ts`（修改） | 注册 `SystemSettingModule` | — | 启动正常 |
| `apps/gateway/src/gateway-auth.guard.ts`（修改） | `PUBLIC_PATHS` 增 `/api/auth/login/mfa`；`isAdminMutation` 增 `/api/system-settings` 的 POST/PUT | — | 白名单可匿名访问；非 admin 写系统设置 403 |

### 5.2 前端

| 文件（新增/修改） | 改动要点 | 关键数据结构 / 接口契约 | 验收点 |
|---|---|---|---|
| `services/authService.ts`（修改） | `login()` 返回含 `requiresMfa/mfaToken/requiresMfaBinding`；新增 `loginMfa(mfaToken, code)`、`generateMfa()`、`confirmMfa(code)`、`disableMfa(password)` | 见 §5.3 契约 | 两步登录流程正确 |
| `services/systemSettingService.ts`（新增） | `getSystemSettings()`、`updateSystemSettings({ requireMfa })` | 复用 `api`（自动解包 + 401 跳转） | 读写成功 |
| `pages/Login.tsx`（修改） | 两步：提交密码 → 依据响应进入「OTP 码」或「强制绑定」步骤 | `requiresMfa` / `requiresMfaBinding` 分支 | 已绑定用户出 OTP 框；未绑定+强制出绑定框 |
| `pages/PersonalCenter.tsx`（修改） | 新增「二次验证」卡片：未绑定时展示 QR（`otpauth://`）+ 密钥 + 确认码输入 + 确认；已绑定时展示状态 + 解绑按钮 | 调用 `authService.generateMfa/confirmMfa/disableMfa` | 扫码绑定→解绑闭环 |
| `pages/SystemSettings.tsx`（新增） | 管理端「必须二次验证」开关 | 读 `getSystemSettings`，写 `updateSystemSettings` | 仅 admin 可见可操作 |
| `components/Layout.tsx`（修改） | 强制绑定阻塞弹窗（`mfaEnabled===false` 且 `requireMfa===true` 时不可跳过）；侧栏「系统管理」增加「系统设置」入口 | 复用 MFA 绑定表单 | 未绑定用户被阻塞，绑定后解除 |
| `App.tsx`（修改） | 注册 `/system-settings` 路由 | — | 路由可达 |
| `package.json`（修改） | 前端增加 `qrcode.react` 依赖 | — | 二维码正常渲染 |

### 5.3 接口契约（摘要，完整见技术设计）

| 方法 | 路径 | 鉴权 | 请求 | 响应 |
|---|---|---|---|---|
| POST | `/api/auth/login` | 公开 | `{email,password}` | 无 2FA：`{employee, token}`；有 2FA：`{requiresMfa:true, mfaToken, employee}`；需强制绑定：`{requiresMfa:true, requiresMfaBinding:true, mfaToken, employee}` |
| POST | `/api/auth/login/mfa` | 公开（白名单） | `{mfaToken, code}` | 成功 `{employee, token}`；失败 400/423（锁定） |
| POST | `/api/auth/mfa/generate` | JWT | — | `{secret, otpauthUrl}`（pending 存 Redis，TTL 10min） |
| POST | `/api/auth/mfa/confirm` | JWT | `{code}` | `{mfaEnabled:true}` |
| POST | `/api/auth/mfa/disable` | JWT | `{password}` | `{mfaEnabled:false}` |
| GET | `/api/system-settings` | JWT(admin) | — | `{requireMfa}` |
| PUT | `/api/system-settings` | JWT(admin) | `{requireMfa}` | `{requireMfa}` |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0205 | 后端 2FA 核心（TOTP 工具 + 员工字段 + 系统设置 + 登录两步 + 递增锁定 + 绑定 API） | [REQ-0205_AUTH_MFA_BACKEND](../requirement/REQ-0205_AUTH_MFA_BACKEND.md) | draft |
| REQ-0206 | 前端 2FA（登录两步 + 个人中心绑定 + 系统设置页 + 强制绑定弹窗） | [REQ-0206_AUTH_MFA_FRONTEND](../requirement/REQ-0206_AUTH_MFA_FRONTEND.md) | draft |

## 7. 关键影响点

- **后端**：auth 模块登录链路、system-settings 新模块、employee schema。
- **前端**：Login / PersonalCenter / Layout / SystemSettings + 路由。
- **数据库**：`u_employees` 增 2 字段；新增 `system_settings` 集合。
- **API**：新增 `/api/auth/login/mfa`、`/api/auth/mfa/*`、`/api/system-settings`。
- **网关**：白名单 + admin 写拦截。
- **文档**：feature/plan/requirement/technical/API。

## 8. 风险与依赖

- **安全**：`mfaToken` 一次性、短 TTL、绑定 `employeeId`、用后即焚；锁定状态存 Redis（防绕过）。
- **依赖**：前端 `qrcode.react` 需 `pnpm install`（届时申请授权）；TOTP 用内置 `crypto` 实现（零后端新依赖）。
- **范围**：邀请登录 `/auth/invite-login`、密码重置 `/reset-password/*` 首版不纳入 2FA 强制（有自身机制），仅标准账号密码登录生效。
- **时区/时间漂移**：TOTP 校验允许 ±1 窗口（30s），降低客户端时间漂移导致的误报。

## 9. 备注

- 锁定策略语义：OTP 码前 3 次免费，第 4 次错锁 1 分钟、第 5 次错锁 2 分钟……成功登录清零；锁定期间提示剩余秒数。
