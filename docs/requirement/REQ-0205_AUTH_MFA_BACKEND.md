# Requirement: REQ-0205_AUTH_MFA_BACKEND

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0205 |
| 所属 Feature | [gateway/auth（认证授权）](../feature/GATEWAY_AUTH.md) |
| 所属 Plan | [AUTH_TWO_FACTOR_PLAN](../plan/AUTH_TWO_FACTOR_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-a41ef27a-ac55-4453-9c01-df00db9bf52a |
| 状态 | draft |
| 创建日期 | 2026-12-07 |
| 最后更新 | 2026-12-07 |

## 2. 需求描述

### 2.1 背景

系统当前仅「邮箱 + 密码」登录，密码通过即签发 JWT，有暴力破解风险。本需求落地后端二次验证（TOTP）基础设施与登录两步协议。

### 2.2 目标

- 提供 RFC 6238 TOTP 生成/校验工具。
- 员工账号支持绑定/解绑 TOTP；管理员可全局开关「必须二次验证」。
- 登录改为两步，并对 OTP 码实施递增锁定（默认 3 次，之后每错一次锁定 +1 分钟）。

### 2.3 验收条件

- [ ] `totp.util.ts` 通过 RFC 4226/6238 测试向量；生成的密钥可被 Google Authenticator 扫码识别。
- [ ] `employee.schema.ts` 新增 `mfaSecret`/`mfaEnabled` 并透出 `/auth/me`、`/auth/verify`。
- [ ] 新增 `system_settings` 集合与 `system-settings` 模块；`GET/PUT /api/system-settings` 仅 admin 可写（网关 403）。
- [ ] `login()` 两步化：未绑定且未强制时行为不变；已绑定/强制时返回 `requiresMfa` + `mfaToken`（不含最终 JWT）。
- [ ] `POST /api/auth/login/mfa` 校验 OTP；前 3 次免费，第 4 次起锁定 `(次数-3)` 分钟，成功清零。
- [ ] 绑定（generate/confirm）与解绑（disable，需密码）闭环可用；网关白名单新增 `/api/auth/login/mfa`。
- [ ] `auth.service.spec.ts` 补 TOTP/锁定/绑定用例，后端 `lint`/`typecheck`/`test` 通过。

## 3. 技术方案摘要

详见 [技术设计](../technical/AUTH_MFA_TECHNICAL_DESIGN.md)。要点：TOTP 用 Node 内置 `crypto` 实现（零新后端依赖）；`mfaToken` 为 Redis 一次性短 TTL 令牌（purpose=login/bind）；递增锁定用 Redis 计数 + 锁定时间戳。

### 影响范围

- **后端**：`shared/utils/totp.util.ts`、`shared/schemas/employee.schema.ts`、`shared/schemas/system-setting.schema.ts`、`modules/system-settings/*`、`modules/auth/*`、`app.module.ts`、`apps/gateway/src/gateway-auth.guard.ts`
- **前端**：无（本需求）
- **数据库**：`u_employees` +2 字段；新增 `system_settings`
- **API**：`/api/auth/login/mfa`、`/api/auth/mfa/generate|confirm|disable`、`/api/system-settings`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0205_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 邀请登录与密码重置首版不纳入 2FA 强制。
- `mfaToken` 用后即焚（`getdel`），防重放。
