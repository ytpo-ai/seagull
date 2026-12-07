# GATEWAY_AUTH 功能文档（认证授权）

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | `gateway/auth` |
| 所属 1 级模块 | gateway |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-a41ef27a-ac55-4453-9c01-df00db9bf52a |
| 状态 | in-progress |
| 创建日期 | 2026-12-07 |
| 最后更新 | 2026-12-07 |

## 1. 功能设计

### 目标

承载系统「认证授权」能力：员工邮箱+密码登录、JWT 签发与校验，以及（本迭代新增）**Google Authenticator 二次验证（TOTP）**——管理员可全局强制、用户可在个人中心绑定、登录页要求输入动态码并对错误尝试实施递增锁定。

### 数据结构

| 实体 | 集合名 | 关键字段 |
|------|--------|----------|
| Employee（员工，扩展） | `u_employees` | 原有字段 + `mfaSecret?`（TOTP base32 密钥）、`mfaEnabled?`（是否已启用） |
| SystemSetting（系统设置，新增） | `system_settings` | `key`(唯一)、`value`(JSON/字符串) —— 支持 `auth.requireMfa` 等全局开关 |

### 核心逻辑

- 登录两步协议：密码校验通过后，若需二次验证，先返回一次性 `mfaToken`（随机串存 Redis，TTL 5 分钟），再经 `POST /api/auth/login/mfa` 校验 6 位 TOTP 码后签发最终 JWT。
- 递增锁定：OTP 码前 3 次免费，第 4 次起每错一次锁定 `(次数-3)` 分钟，成功登录清零（Redis 计数 + 锁定时间戳）。
- 强制绑定：管理员开启「必须二次验证」后，未绑定用户登录（密码通过后）进入不可跳过的绑定流程，绑定完成才进入系统。
- 个人中心绑定：生成 base32 密钥 + `otpauth://` 二维码 → 用户扫码 → 输入动态码确认 → 落库 `mfaSecret` + `mfaEnabled=true`；解绑需二次确认密码。

## 2. 需求追溯

| Plan | Requirement | Development | Fix |
|------|------------|-------------|-----|
| [AUTH_TWO_FACTOR_PLAN](../plan/AUTH_TWO_FACTOR_PLAN.md) | [REQ-0205 后端 2FA 核心](../requirement/REQ-0205_AUTH_MFA_BACKEND.md) | [开发记录](../development/REQ-0205_DEVELOPMENT.md) | — |
| 同上 | [REQ-0206 前端 2FA](../requirement/REQ-0206_AUTH_MFA_FRONTEND.md) | [开发记录](../development/REQ-0206_DEVELOPMENT.md) | — |

## 3. 相关文档

- 规划文档：`docs/plan/AUTH_TWO_FACTOR_PLAN.md`
- 需求文档：`docs/requirement/REQ-0205_AUTH_MFA_BACKEND.md`、`docs/requirement/REQ-0206_AUTH_MFA_FRONTEND.md`
- 技术文档：`docs/technical/AUTH_MFA_TECHNICAL_DESIGN.md`
- API 文档：`docs/api/GATEWAY_API.md`（鉴权策略 + 白名单）

## 4. 相关代码文件

- 后端：
  - `app/backend/src/shared/utils/totp.util.ts`（新增）
  - `app/backend/src/shared/schemas/employee.schema.ts`（修改）
  - `app/backend/src/shared/schemas/system-setting.schema.ts`（新增）
  - `app/backend/src/modules/system-settings/`（新增）
  - `app/backend/src/modules/auth/auth.service.ts`、`auth.controller.ts`、`auth.module.ts`（修改）
  - `app/backend/src/app.module.ts`（修改）
  - `app/backend/apps/gateway/src/gateway-auth.guard.ts`（修改）
- 前端：
  - `app/frontend/src/services/authService.ts`（修改）
  - `app/frontend/src/services/systemSettingService.ts`（新增）
  - `app/frontend/src/pages/Login.tsx`（修改）
  - `app/frontend/src/pages/PersonalCenter.tsx`（修改）
  - `app/frontend/src/pages/SystemSettings.tsx`（新增）
  - `app/frontend/src/components/Layout.tsx`（修改）
  - `app/frontend/src/App.tsx`（修改）
