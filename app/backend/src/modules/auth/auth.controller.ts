import { Controller, Get, Post, Body, Headers, UnauthorizedException } from '@nestjs/common';
import {
  AuthService,
  LoginDto,
  AuthResponse,
  FeishuBindTokenResponse,
  RedirectTokenResponse,
} from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * 员工登录
   */
  @Post('login')
  async login(@Body() dto: LoginDto): Promise<AuthResponse> {
    return this.authService.login(dto);
  }

  /**
   * 验证Token
   */
  @Get('verify')
  async verify(@Headers('authorization') authHeader: string): Promise<any> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('无效的Token');
    }

    const token = authHeader.replace('Bearer ', '');
    const employee = await this.authService.getProfileFromToken(token);

    if (!employee) {
      throw new UnauthorizedException('Token已过期或无效');
    }

    return {
      valid: true,
      employee,
    };
  }

  /**
   * 刷新Token
   */
  @Post('refresh')
  async refresh(@Headers('authorization') authHeader: string): Promise<{ token: string }> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('无效的Token');
    }

    const token = authHeader.replace('Bearer ', '');
    const newToken = await this.authService.refreshToken(token);

    return { token: newToken };
  }

  /**
   * 修改密码
   */
  @Post('change-password')
  async changePassword(
    @Headers('authorization') authHeader: string,
    @Body() body: { oldPassword: string; newPassword: string }
  ): Promise<{ success: boolean; message: string }> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('无效的Token');
    }

    const token = authHeader.replace('Bearer ', '');
    const employee = await this.authService.getEmployeeFromToken(token);

    if (!employee) {
      throw new UnauthorizedException('Token已过期或无效');
    }

    await this.authService.changePassword(
      employee.id,
      body.oldPassword,
      body.newPassword
    );

    return {
      success: true,
      message: '密码修改成功',
    };
  }

  /**
   * 获取当前用户信息
   */
  @Get('me')
  async getCurrentUser(@Headers('authorization') authHeader: string): Promise<any> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('无效的Token');
    }

    const token = authHeader.replace('Bearer ', '');
    const employee = await this.authService.getProfileFromToken(token);

    if (!employee) {
      throw new UnauthorizedException('Token已过期或无效');
    }

    return employee;
  }

  /**
   * 通过邀请链接登录（校验邀请 + 找/建员工 + 签发 JWT）
   */
  @Post('invite-login')
  async inviteLogin(@Body() body: { code: string; linkToken: string }): Promise<any> {
    return this.authService.loginViaInvitation(body.code, body.linkToken);
  }

  /**
   * 首次设置密码（接受邀请 = 设置密码）
   */
  @Post('set-initial-password')
  async setInitialPassword(
    @Headers('authorization') authHeader: string,
    @Body() body: { password: string },
  ): Promise<any> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('无效的Token');
    }

    const token = authHeader.replace('Bearer ', '');
    const employee = await this.authService.getEmployeeFromToken(token);

    if (!employee) {
      throw new UnauthorizedException('Token已过期或无效');
    }

    const profile = await this.authService.setInitialPassword(employee.id, body.password);
    return {
      success: true,
      data: profile,
      message: '密码设置成功',
    };
  }

  /**
   * 生成密码重置链接（管理员在员工列表触发）
   */
  @Post('reset-password/request')
  async requestPasswordReset(
    @Headers('authorization') authHeader: string,
    @Body() body: { employeeId: string },
  ): Promise<any> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('无效的Token');
    }

    const token = authHeader.replace('Bearer ', '');
    const employee = await this.authService.getEmployeeFromToken(token);
    if (!employee) {
      throw new UnauthorizedException('Token已过期或无效');
    }

    const result = await this.authService.requestPasswordReset(body.employeeId);
    return {
      success: true,
      data: result,
      message: '重置链接已生成',
    };
  }

  /**
   * 通过重置 token 设置新密码（公开）
   */
  @Post('reset-password/set')
  async resetPassword(@Body() body: { token: string; password: string }): Promise<any> {
    await this.authService.resetPasswordViaToken(body.token, body.password);
    return {
      success: true,
      message: '密码重置成功',
    };
  }

  /**
   * 生成飞书绑定一次性 Token
   */
  @Post('me/feishu-bind-token')
  async generateFeishuBindToken(@Headers('authorization') authHeader: string): Promise<FeishuBindTokenResponse> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('无效的Token');
    }

    const token = authHeader.replace('Bearer ', '');
    const employee = await this.authService.getEmployeeFromToken(token);

    if (!employee) {
      throw new UnauthorizedException('Token已过期或无效');
    }

    return this.authService.generateFeishuBindToken(employee.id);
  }

  /**
   * 签发 LifeScript 跳转一次性 token
   */
  @Post('issue-redirect-token')
  async issueRedirectToken(@Headers('authorization') authHeader: string): Promise<RedirectTokenResponse> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('无效的Token');
    }

    const token = authHeader.replace('Bearer ', '');
    const employee = await this.authService.getEmployeeFromToken(token);

    if (!employee) {
      throw new UnauthorizedException('Token已过期或无效');
    }

    return this.authService.generateLifeScriptRedirectToken(employee.id);
  }

  /**
   * 签发通用跳转一次性 token（用于项目外部链接）
   */
  @Post('issue-generic-redirect-token')
  async issueGenericRedirectToken(@Headers('authorization') authHeader: string): Promise<RedirectTokenResponse> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('无效的Token');
    }

    const token = authHeader.replace('Bearer ', '');
    const employee = await this.authService.getEmployeeFromToken(token);

    if (!employee) {
      throw new UnauthorizedException('Token已过期或无效');
    }

    return this.authService.generateGenericRedirectToken(employee.id);
  }
}
