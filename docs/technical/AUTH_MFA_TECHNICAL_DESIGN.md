# AUTH_MFA_TECHNICAL_DESIGN（Google Authenticator 二次验证技术设计）

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | `AUTH_MFA_TECHNICAL_DESIGN` |
| 所属 Feature | [gateway/auth](../feature/GATEWAY_AUTH.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-a41ef27a-ac55-4453-9c01-df00db9bf52a |
| 创建日期 | 2026-12-07 |
| 最后更新 | 2026-12-07 |

---

## 1. TOTP 算法（RFC 6238 / RFC 4226）

- 密钥：20 随机字节 → base32（RFC 4648，无 padding，大写）。
- URI：`otpauth://totp/{issuer}:{account}?secret={base32}&issuer={issuer}&algorithm=SHA1&digits=6&period=30`。
- 校验：`counter = floor(unixSeconds / 30)` → 8 字节 big-endian → `HMAC-SHA1(key, counter)` → 动态截断 → 6 位十进制。
- 容差：`window=1`（允许前后各 1 个窗口），降低时间漂移误报。
- 实现：Node 内置 `crypto`（`createHmac('sha1', key)`），零新后端依赖。

## 2. 数据模型

### 2.1 Employee（`u_employees`，扩展）

| 字段 | 类型 | 说明 |
|---|---|---|
| `mfaSecret` | string? | TOTP base32 密钥（仅绑定后写入，明文存储同密码哈希级别） |
| `mfaEnabled` | boolean? | 是否已启用二次验证 |

> `toProfile()` 与 `/auth/me`、`/auth/verify` 透出 `mfaEnabled`（布尔，缺省 false）。

### 2.2 SystemSetting（`system_settings`，新增）

| 字段 | 类型 | 说明 |
|---|---|---|
| `key` | string（unique） | 如 `auth.requireMfa` |
| `value` | Mixed | 布尔/字符串/JSON |
| `createdAt` / `updatedAt` | Date | timestamps |

### 2.3 Redis 键（一次性令牌 / 锁定 / 待绑定）

| 键 | 内容 | TTL |
|---|---|---|
| `auth:mfa:<mfaToken>` | `{ employeeId, purpose: 'login'\|'bind', pendingSecret? }` | 5 min |
| `auth:mfa:pending:<employeeId>` | 待确认的 base32 secret | 10 min |
| `auth:mfa:fail:<employeeId>` | 失败计数 | 15 min（空闲窗口） |
| `auth:mfa:lock:<employeeId>` | 锁定时长（秒） | = 锁定剩余秒数 |

## 3. 登录两步时序

```
用户 ──POST /api/auth/login {email,password}──▶ AuthService.login()
   ├─ 无 mfaEnabled 且 requireMfa=false ──▶ 直接签发 JWT（现状不变）
   ├─ mfaEnabled=true ──▶ 生成 mfaToken(redis purpose=login) ──▶ {requiresMfa:true, mfaToken}
   └─ mfaEnabled=false 且 requireMfa=true ──▶ 生成 mfaToken(redis purpose=bind) ──▶ {requiresMfa:true, requiresMfaBinding:true, mfaToken}

用户 ──POST /api/auth/login/mfa {mfaToken, code}──▶ AuthService.loginMfa()
   ├─ 锁定中 ──▶ 423，返回剩余秒数
   ├─ purpose=login：校验 code → 成功签发 JWT 并清零；失败计数/锁定
   └─ purpose=bind ：校验 code → 落库 mfaSecret+mfaEnabled=true → 签发 JWT 并清零
```

## 4. 递增锁定状态机

- 失败计数 `fail`（Redis `incr`），成功即 `del` 计数与锁定键。
- `fail <= 3`：仅计数，返回「验证码错误，剩余 `3-fail` 次机会」。
- `fail > 3`：`lockSeconds = (fail - 3) * 60`，写 `auth:mfa:lock`（TTL=lockSeconds），返回 423 + 剩余秒数。
- 锁定到期后再次失败，计数继续递增 → 锁定时间继续放大（第 5 错 = 2 分钟）。

## 5. API 契约

| 方法 | 路径 | 鉴权 | 请求体 | 成功响应 | 失败 |
|---|---|---|---|---|---|
| POST | `/api/auth/login` | 公开 | `{email,password}` | 见 §3 | 400/404 |
| POST | `/api/auth/login/mfa` | 公开 | `{mfaToken,code}` | `{employee, token}` | 400 验证码错误 / 423 锁定 |
| POST | `/api/auth/mfa/generate` | JWT | — | `{secret, otpauthUrl}` | 401 |
| POST | `/api/auth/mfa/confirm` | JWT | `{code}` | `{mfaEnabled:true}` | 400 |
| POST | `/api/auth/mfa/disable` | JWT | `{password}` | `{mfaEnabled:false}` | 400 密码错误 |
| GET | `/api/system-settings` | JWT(admin) | — | `{requireMfa}` | 403 |
| PUT | `/api/system-settings` | JWT(admin) | `{requireMfa}` | `{requireMfa}` | 403 |

## 6. 安全要点

- `mfaToken` 随机 32 字节 hex、一次性、`getdel` 用后即焚、绑定 `employeeId`。
- 解绑需再次验证登录密码；绑定确认需校验 TOTP 码，防中间人伪绑定。
- 系统设置写操作在网关 `isAdminMutation` 拦截（`tier=admin` 或 `role ∈ {founder,co_founder,ceo,cto}`）。
- 网关 `PUBLIC_PATHS` 仅新增 `/api/auth/login/mfa`；`/api/auth/mfa/generate|confirm|disable` 保持 JWT 鉴权。
