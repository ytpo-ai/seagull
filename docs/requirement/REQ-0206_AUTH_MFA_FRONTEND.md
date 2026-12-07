# Requirement: REQ-0206_AUTH_MFA_FRONTEND

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0206 |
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

后端（REQ-0205）已提供 2FA 接口。本需求落地前端：登录两步流程、个人中心绑定、系统管理开关与强制绑定弹窗。

### 2.2 目标

- 登录页支持「密码 → OTP 码（或强制绑定）」两步流程。
- 个人中心支持绑定/解绑 Google Authenticator（二维码 + 密钥 + 确认码）。
- 系统管理新增「系统设置」页，管理员可开关「必须二次验证」。
- 开启强制后，未绑定用户登录被阻塞，完成绑定后才能进入系统。

### 2.3 验收条件

- [ ] `Login.tsx` 依据登录响应进入 OTP 码步骤或强制绑定步骤；错误提示（含锁定剩余时间）展示正确。
- [ ] `PersonalCenter.tsx` 展示绑定区：未绑定时 QR + 密钥 + 确认码输入 + 确认；已绑定时状态 + 解绑（需密码）。
- [ ] 新增 `SystemSettings.tsx` + `/system-settings` 路由 + 侧栏「系统管理」入口；仅 admin 可见可操作。
- [ ] `Layout.tsx` 在 `requireMfa=true` 且当前用户 `mfaEnabled=false` 时弹出不可跳过的绑定弹窗，绑定成功后解除。
- [ ] 前端 `lint`/`build` 通过；`qrcode.react` 依赖安装后二维码正常渲染。

## 3. 技术方案摘要

详见 [技术设计](../technical/AUTH_MFA_TECHNICAL_DESIGN.md)。前端复用 `api`（自动解包 + 401 跳转）与 `react-query`；QR 用 `qrcode.react` 渲染 `otpauth://` URI。

### 影响范围

- **后端**：无（本需求）
- **前端**：`services/authService.ts`、`services/systemSettingService.ts`（新增）、`pages/Login.tsx`、`pages/PersonalCenter.tsx`、`pages/SystemSettings.tsx`（新增）、`components/Layout.tsx`、`App.tsx`、`package.json`
- **数据库**：无
- **API**：对接 `/api/auth/login/mfa`、`/api/auth/mfa/*`、`/api/system-settings`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0206_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0205 后端接口先就绪；`qrcode.react` 安装需 `pnpm install` 授权。
