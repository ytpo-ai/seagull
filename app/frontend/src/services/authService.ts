import api from '../lib/axios';

export interface LoginDto {
  email: string;
  password: string;
}

export interface LoginEmployee {
  id: string;
  name: string;
  email: string;
  type: string;
  role: string;
  mfaEnabled?: boolean;
}

export interface AuthResponse {
  employee: LoginEmployee;
  token: string;
}

export interface MfaRequiredResponse {
  employee: LoginEmployee;
  requiresMfa: true;
  mfaToken: string;
  requiresMfaBinding?: boolean;
  secret?: string;
  otpauthUrl?: string;
}

export type LoginResponse = AuthResponse | MfaRequiredResponse;

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  type: string;
  role: string;
  tier?: string;
  passwordSet?: boolean;
  mfaEnabled?: boolean;
}

export interface FeishuBindTokenResponse {
  token: string;
  expiresIn: number;
  command: string;
}

export interface LifeScriptRedirectTokenResponse {
  redirectToken: string;
  expiresIn: number;
}

interface ApiEnvelope<T> {
  code: number;
  message: string;
  data: T;
  timestamp: string;
  requestId: string;
}

class AuthService {
  private tokenKey = 'auth_token';
  private userKey = 'current_user';

  private unwrapApiData<T>(payload: T | ApiEnvelope<T>): T {
    if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
      return (payload as ApiEnvelope<T>).data;
    }

    return payload as T;
  }

  async login(data: LoginDto): Promise<LoginResponse> {
    const response = await api.post('/auth/login', data);
    const authData = this.unwrapApiData<LoginResponse>(response.data);
    const token = (authData as AuthResponse).token;
    if (token) {
      this.persistSession(token, authData.employee);
    }
    return authData;
  }

  /** 登录第二步：校验 TOTP 码，成功签发最终 JWT（公开端点）。 */
  async loginMfa(mfaToken: string, code: string): Promise<AuthResponse> {
    const response = await api.post('/auth/login/mfa', { mfaToken, code });
    const authData = this.unwrapApiData<AuthResponse>(response.data);
    this.persistSession(authData.token, authData.employee);
    return authData;
  }

  /** 生成二次验证绑定二维码（JWT 鉴权）。 */
  async generateMfa(): Promise<{ secret: string; otpauthUrl: string }> {
    const response = await api.post('/auth/mfa/generate');
    return this.unwrapApiData<{ secret: string; otpauthUrl: string }>(response.data);
  }

  /** 确认二次验证绑定（JWT 鉴权）。 */
  async confirmMfa(code: string): Promise<{ mfaEnabled: boolean }> {
    const response = await api.post('/auth/mfa/confirm', { code });
    return this.unwrapApiData<{ mfaEnabled: boolean }>(response.data);
  }

  /** 解绑二次验证（JWT 鉴权，需登录密码）。 */
  async disableMfa(password: string): Promise<{ mfaEnabled: boolean }> {
    const response = await api.post('/auth/mfa/disable', { password });
    return this.unwrapApiData<{ mfaEnabled: boolean }>(response.data);
  }

  private persistSession(token: string, employee: LoginEmployee): void {
    localStorage.setItem(this.tokenKey, token);
    localStorage.setItem(this.userKey, JSON.stringify(employee));
  }

  /** 通过邀请链接登录（校验邀请 + 找/建员工 + 签发 JWT）。 */
  async loginViaInvitation(code: string, linkToken: string): Promise<{
    token: string;
    employee: CurrentUser;
    needsPassword: boolean;
  }> {
    const response = await api.post('/auth/invite-login', { code, linkToken });
    const data = response.data as { token: string; employee: CurrentUser; needsPassword: boolean };
    localStorage.setItem(this.tokenKey, data.token);
    localStorage.setItem(this.userKey, JSON.stringify(data.employee));
    return data;
  }

  /** 首次设置密码（接受邀请 = 设置密码）。 */
  async setInitialPassword(password: string): Promise<void> {
    await api.post('/auth/set-initial-password', { password });
  }

  /** 生成密码重置链接（管理员在员工列表触发）。 */
  async requestPasswordReset(employeeId: string): Promise<{ link: string }> {
    const response = await api.post('/auth/reset-password/request', { employeeId });
    const data = response.data as { token: string };
    return { link: `${window.location.origin}/reset-password/${data.token}` };
  }

  /** 通过重置 token 设置新密码。 */
  async resetPassword(token: string, password: string): Promise<void> {
    await api.post('/auth/reset-password/set', { token, password });
  }

  async verify(): Promise<CurrentUser | null> {
    const token = this.getToken();
    if (!token) return null;

    try {
      const response = await api.get('/auth/verify', {
        headers: { Authorization: `Bearer ${token}` }
      });
      return this.unwrapApiData<{ valid: boolean; employee: CurrentUser }>(response.data).employee;
    } catch {
      this.logout();
      return null;
    }
  }

  async getCurrentUser(): Promise<CurrentUser | null> {
    const stored = localStorage.getItem(this.userKey);
    if (!stored) return null;

    try {
      const response = await api.get('/auth/me', {
        headers: { Authorization: `Bearer ${this.getToken()}` }
      });
      return this.unwrapApiData<CurrentUser>(response.data);
    } catch {
      return JSON.parse(stored);
    }
  }

  async refreshToken(): Promise<void> {
    const token = this.getToken();
    if (!token) return;

    const response = await api.post('/auth/refresh', {}, {
      headers: { Authorization: `Bearer ${token}` }
    });
    
    localStorage.setItem(this.tokenKey, this.unwrapApiData<{ token: string }>(response.data).token);
  }

  async changePassword(oldPassword: string, newPassword: string): Promise<void> {
    const token = this.getToken();
    await api.post('/auth/change-password', 
      { oldPassword, newPassword },
      { headers: { Authorization: `Bearer ${token}` } }
    );
  }

  async generateFeishuBindToken(): Promise<FeishuBindTokenResponse> {
    const response = await api.post('/auth/me/feishu-bind-token');
    return this.unwrapApiData<FeishuBindTokenResponse>(response.data);
  }

  async generateLifeScriptRedirectToken(): Promise<LifeScriptRedirectTokenResponse> {
    const response = await api.post('/auth/issue-redirect-token');
    return this.unwrapApiData<LifeScriptRedirectTokenResponse>(response.data);
  }

  async generateGenericRedirectToken(): Promise<LifeScriptRedirectTokenResponse> {
    const response = await api.post('/auth/issue-generic-redirect-token');
    return this.unwrapApiData<LifeScriptRedirectTokenResponse>(response.data);
  }

  getToken(): string | null {
    return localStorage.getItem(this.tokenKey);
  }

  isLoggedIn(): boolean {
    return !!this.getToken();
  }

  logout(): void {
    localStorage.removeItem(this.tokenKey);
    localStorage.removeItem('token');
    localStorage.removeItem(this.userKey);
  }
}

export const authService = new AuthService();
export default authService;
