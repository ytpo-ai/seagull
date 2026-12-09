# Development: REQ-0205_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0205_DEVELOPMENT |
| 关联 Requirement | [REQ-0205_AUTH_MFA_BACKEND](../requirement/REQ-0205_AUTH_MFA_BACKEND.md) |
| 所属 Feature | [gateway/auth（认证授权）](../feature/GATEWAY_AUTH.md) |
| 所属 Plan | [AUTH_TWO_FACTOR_PLAN](../plan/AUTH_TWO_FACTOR_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-41c54b5d-bc46-4e59-ab8b-df77c2f04c81 |
| 开发日期 | 2026-12-07 |
| 状态 | 已完成 |

## 2. 实现摘要

落地后端二次验证（Google Authenticator TOTP）核心：

- **TOTP 工具**：`totp.util.ts` 用 Node 内置 `crypto` 实现 RFC 4226/6238（HMAC-SHA1 + 动态截断 + base32，零新后端依赖）；密钥 20 字节 → 32 位 base32；校验 6 位码，允许 ±1 窗口（30s）。
- **登录两步协议**：密码校验通过后按需返回一次性 `mfaToken`（Redis `auth:mfa:<token>`，TTL 5 分钟，用后即焚）；`POST /api/auth/login/mfa` 校验 TOTP 后签发最终 JWT。未绑定且未强制时行为与现状完全一致。
- **递增锁定**：OTP 码前 3 次免费（失败计数 `auth:mfa:fail:<employeeId>`，TTL 15 分钟），第 4 次起锁定 `(次数-3)` 分钟（`auth:mfa:lock:<employeeId>` 存 deadline 时间戳 + TTL），成功清零。
- **绑定/解绑**：`mfa/generate`（生成 secret+otpauth URI，pending 存 Redis 10 分钟）、`mfa/confirm`（校验码后落库 `mfaSecret`/`mfaEnabled=true`）、`mfa/disable`（需登录密码）。
- **强制绑定**：开启「必须二次验证」后，未绑定用户登录返回 `requiresMfaBinding` + 一次性 `mfaToken`（purpose=bind，含 `pendingSecret` + `otpauthUrl`），`login/mfa` 校验后落库并签发 JWT。
- **系统设置**：新增 `system_settings` 集合与 `system-settings` 模块（`GET/PUT /api/system-settings`）。
- **网关**：白名单新增 `/api/auth/login/mfa`；`isAdminMutation` 拦截 `/api/system-settings` 写（仅 admin）。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/src/shared/utils/totp.util.ts`（新增） | `base32Encode/Decode`、`generateTotpSecret`、`buildOtpauthUrl`、`generateHotp`、`generateTotp`、`verifyTotp`（RFC 4226/6238） |
| `app/backend/src/shared/utils/totp.util.spec.ts`（新增） | RFC 4226 10 组 HOTP 测试向量、base32 往返、±1 窗口容差 |
| `app/backend/src/shared/schemas/system-setting.schema.ts`（新增） | `system_settings` 键值集合（`key` unique + `value` Mixed + timestamps） |
| `app/backend/src/modules/system-settings/`（新增） | module/service/controller：`getBool`/`setValue`/`getSettings`/`updateSettings` |
| `app/backend/src/shared/schemas/employee.schema.ts` | 新增 `mfaSecret?`、`mfaEnabled?`（default false） |
| `app/backend/src/modules/auth/auth.service.ts` | `login()` 两步化；新增 `loginMfa()`（锁定/计数/清零）、`generateMfa`/`confirmMfa`/`disableMfa`；`toProfile`/`toLoginEmployee` 透出 `mfaEnabled` |
| `app/backend/src/modules/auth/auth.controller.ts` | 新增 `POST /auth/login/mfa`、`/auth/mfa/generate|confirm|disable`；`resolveEmployee` 辅助 |
| `app/backend/src/modules/auth/auth.module.ts` | import `SystemSettingModule` |
| `app/backend/src/app.module.ts` | 注册 `SystemSettingModule` |
| `app/backend/apps/gateway/src/gateway-auth.guard.ts` | `PUBLIC_PATHS` 增 `/api/auth/login/mfa`；`isAdminMutation` 增 `/api/system-settings` POST/PUT |
| `app/backend/src/modules/auth/auth.service.spec.ts` | 修正构造函数入参；补登录两步/锁定(423)/绑定(bind 落库)/解绑用例 |

### 前端

| 文件 | 改动说明 |
|------|----------|
| 无 | 本需求仅后端（前端见 REQ-0206） |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `u_employees` | 新增可选字段 `mfaSecret`（string）、`mfaEnabled`（boolean，default false） |
| `system_settings`（新增集合） | `key`（unique）+ `value`（Mixed）+ timestamps |

## 4. 验证结果

- [x] 单元测试通过：`totp.util.spec.ts`（19 用例）+ `auth.service.spec.ts`（17 用例）全部通过
- [x] Lint / TypeCheck 通过：`nest build legacy`（exit 0）、`eslint`（改动文件）通过
- [x] 功能验证通过：全量 `jest` 单测中本次新增/改动 spec 无回归（全量 66 通过，26 失败均为既有 unrelated：orchestration 被注释、channel/feishu、infra/redis SIGTERM）
- 验证说明：`HttpStatus` 枚举无 423 LOCKED，用数字常量 `423`；全量 typecheck 中仅存既有 `apps/agents` mcp-client 的 TS4053 报错，与本次无关

## 5. 踩坑记录

- **Nest 10 `HttpStatus` 无 `LOCKED`(423)**：`HttpStatus` 枚举 422 后直接 429，需用数字常量 `423` 或自定义。
- **`getdel` 用后即焚语义**：按设计「失败保留、成功即焚」实现——`loginMfa` 用 `get` 读取校验，成功时再 `getdel`，避免错误码即烧 token 导致无法「3 次免费」重试；`RedisService.getdel` 已内置 Lua 兜底。
- **Mongoose `.lean()` 类型**：`findOne().lean()` 返回 `FlattenMaps`，直接断言为 `Document` 触发 TS2352，改用结构化类型 `{ value?: unknown }`。
- **worktree 依赖**：`node_modules` 经符号链接复用主仓库（同 commit 同 package.json），后端零新依赖无需 install；前端因新增 `qrcode.react` 单独 `pnpm install`。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | 无 | — |
