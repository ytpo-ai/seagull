import { Controller, Get, Post, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { InvitationService, CreateInvitationDto } from './invitation.service';
import { AdminGuard } from '../../shared/common/guards/admin.guard';

@Controller('invitations')
export class InvitationController {
  constructor(private readonly invitationService: InvitationService) {}

  /**
   * 创建邀请
   */
  @Post()
  @UseGuards(AdminGuard)
  async createInvitation(@Body() dto: CreateInvitationDto) {
    const invitation = await this.invitationService.createInvitation(dto);
    const link = this.invitationService.getInvitationLink(invitation.code, invitation.linkToken);

    return {
      success: true,
      data: { ...invitation, link },
      message: '邀请创建成功',
    };
  }

  /**
   * 获取组织下的所有邀请
   */
  @Get('organization')
  @UseGuards(AdminGuard)
  async getByOrganization() {
    const invitations = await this.invitationService.getByOrganization();
    return { success: true, data: invitations };
  }

  /**
   * 获取邀请统计
   */
  @Get('stats')
  @UseGuards(AdminGuard)
  async getStats() {
    const stats = await this.invitationService.getStats();
    return { success: true, data: stats };
  }

  /**
   * 验证邀请
   */
  @Post('validate')
  async validateInvitation(@Body() body: { code: string; linkToken: string }) {
    const result = await this.invitationService.validateInvitation(body.code, body.linkToken);
    return {
      valid: result.valid,
      error: result.error,
      data: result.invitation
        ? {
            id: result.invitation.id,
            name: result.invitation.name,
            email: result.invitation.email,
            tier: result.invitation.tier,
            invitedByName: result.invitation.invitedByName,
            message: result.invitation.message,
            expiresAt: result.invitation.expiresAt,
          }
        : undefined,
    };
  }

  /**
   * 取消邀请
   */
  @Post(':id/cancel')
  @UseGuards(AdminGuard)
  async cancelInvitation(@Param('id') id: string) {
    const invitation = await this.invitationService.cancelInvitation(id);
    return {
      success: !!invitation,
      message: invitation ? '邀请已取消' : '邀请不存在',
    };
  }

  /**
   * 重新发送邀请
   */
  @Post(':id/resend')
  @UseGuards(AdminGuard)
  async resendInvitation(
    @Param('id') id: string,
    @Body() body: { expiresInDays?: number },
  ) {
    const invitation = await this.invitationService.resendInvitation(id, body.expiresInDays);
    if (!invitation) {
      return { success: false, message: '邀请不存在' };
    }

    const link = this.invitationService.getInvitationLink(invitation.code, invitation.linkToken);
    return {
      success: true,
      data: { ...invitation, link },
      message: '邀请已重新发送',
    };
  }
}
