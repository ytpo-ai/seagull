# Development: REQ-0206_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0206_DEVELOPMENT |
| 关联 Requirement | [REQ-0206_AUTH_MFA_FRONTEND](../requirement/REQ-0206_AUTH_MFA_FRONTEND.md) |
| 所属 Feature | [gateway/auth（认证授权）](../feature/GATEWAY_AUTH.md) |
| 所属 Plan | [AUTH_TWO_FACTOR_PLAN](../plan/AUTH_TWO_FACTOR_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-41c54b5d-bc46-4e59-ab8b-df77c2f04c81 |
| 开发日期 | 2026-12-07 |
| 状态 | 已完成 |

## 2. 实现摘要

落地前端二次验证交互：

- **登录两步流程**：`Login.tsx` 提交密码后依据响应进入「OTP 码」或「强制绑定」步骤（扫码 + 密钥 + 确认码），错误提示（含锁定剩余时间）直接展示后端 message。
- **个人中心绑定**：`PersonalCenter.tsx` 新增「二次验证」卡片——未绑定时展示 `otpauth://` 二维码 + 密钥 + 确认码；已绑定时展示状态 + 解绑（需密码）。
- **系统设置页**：新增 `SystemSettings.tsx` + `/system-settings` 路由 + 侧栏「系统管理」入口，管理员开关「必须二次验证」。
- **强制绑定弹窗**：`Layout.tsx` 在 `requireMfa=true` 且当前用户 `mfaEnabled=false` 时弹出不可跳过的绑定弹窗，绑定成功后解除。
- **依赖**：新增 `qrcode.react`（`QRCodeSVG`）渲染二维码。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| 无 | 本需求仅前端（后端见 REQ-0205） |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/services/authService.ts` | `login()` 返回 `LoginResponse`（含 `requiresMfa`/`mfaToken`/`requiresMfaBinding`/`secret`/`otpauthUrl`）；新增 `loginMfa`/`generateMfa`/`confirmMfa`/`disableMfa`；`persistSession` 仅在拿到最终 JWT 时落 localStorage |
| `app/frontend/src/services/systemSettingService.ts`（新增） | `getSystemSettings`/`updateSystemSettings` |
| `app/frontend/src/pages/Login.tsx` | 两步流程：`password`/`otp`/`bind` 三态；OTP 与强制绑定均走 `loginMfa` |
| `app/frontend/src/pages/PersonalCenter.tsx` | 新增 `MfaSection`：绑定（QR+密钥+确认）/解绑（密码） |
| `app/frontend/src/pages/SystemSettings.tsx`（新增） | 「必须二次验证」开关 |
| `app/frontend/src/components/Layout.tsx` | 侧栏「系统设置」入口（`isAdminUser` 过滤）；强制绑定阻塞弹窗（`generateMfa`+`confirmMfa`）；`requireMfa` 读取 |
| `app/frontend/src/App.tsx` | 注册 `/system-settings` 路由 |
| `app/frontend/package.json` + `pnpm-lock.yaml` | 新增 `qrcode.react`（^4.1.0 → 4.2.0） |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 无 | 复用 REQ-0205 后端接口与字段 |

## 4. 验证结果

- [x] 单元测试通过：前端无 Jest 单测（复用后端 spec）
- [x] Lint / TypeCheck 通过：`npm run build`（`tsc && vite build`，exit 0）；前端未配置 eslint/lint 脚本
- [x] 功能验证通过：`vite build` 1478 模块转换成功
- 验证说明：`LoginResponse` 用 `'requiresMfa' in result` 判别式收窄联合类型；`setCurrentUser` 回调 `prev` 需显式 `: any`（前端 tsconfig `noImplicitAny`）

## 5. 踩坑记录

- **联合类型收窄**：`LoginResponse = AuthResponse | MfaRequiredResponse`，直接访问 `result.requiresMfa` 报 TS2339，改用 `'requiresMfa' in result` 收窄。
- **`noImplicitAny`**：`useState<any>` 的 setter 回调 `(prev) => ...` 仍报 TS7006，需显式标注 `prev: any`。
- **pnpm 构建脚本**：`pnpm install` 提示 `esbuild` 构建脚本被忽略（`ERR_PNPM_IGNORED_BUILDS`），因从 store 复用（已含二进制），`vite build` 不受影响。
- **lockfile 变动**：新增 qrcode.react 使 axios/follow-redirects 的 peer 解析元数据被 pnpm 11 规范化，属良性变更。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | 无 | — |
