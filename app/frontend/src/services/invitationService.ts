import api from '../lib/axios';

export enum InvitationStatus {
  PENDING = 'pending',
  ACCEPTED = 'accepted',
  EXPIRED = 'expired',
  CANCELLED = 'cancelled',
}

export type InvitationTier = 'admin' | 'employee';

export interface Invitation {
  id: string;
  code: string;
  invitedBy: string;
  invitedByName: string;
  email?: string;
  name?: string;
  tier: InvitationTier;
  departmentId?: string;
  positionId?: string;
  message?: string;
  employeeId?: string;
  linkToken: string;
  expiresAt: string;
  status: InvitationStatus;
  usedAt?: string;
  usedBy?: string;
  maxUses: number;
  usedCount: number;
  createdAt: string;
  link?: string;
}

export interface CreateInvitationDto {
  invitedBy: string;
  invitedByName: string;
  name?: string;
  email?: string;
  tier?: InvitationTier;
  departmentId?: string;
  positionId?: string;
  message?: string;
  expiresInDays?: number;
  maxUses?: number;
  employeeId?: string;
}

export interface InvitationStats {
  total: number;
  pending: number;
  accepted: number;
  expired: number;
  cancelled: number;
}

/** 生成邀请链接：以前端当前 origin 为准，避免写死 localhost。 */
export function buildInvitationLink(code: string, linkToken: string, baseUrl?: string): string {
  const base = baseUrl || window.location.origin;
  return `${base}/invite/${code}?token=${linkToken}`;
}

class InvitationService {
  async createInvitation(data: CreateInvitationDto): Promise<Invitation> {
    const response = await api.post('/invitations', data);
    return response.data;
  }

  async getByOrganization(): Promise<Invitation[]> {
    const response = await api.get('/invitations/organization');
    return response.data;
  }

  async getStats(): Promise<InvitationStats> {
    const response = await api.get('/invitations/stats');
    return response.data;
  }

  async validateInvitation(code: string, linkToken: string): Promise<{
    valid: boolean;
    error?: string;
    data?: {
      id: string;
      name?: string;
      email?: string;
      tier: string;
      invitedByName: string;
      message?: string;
      expiresAt: string;
    };
  }> {
    const response = await api.post('/invitations/validate', { code, linkToken });
    return response.data;
  }

  async cancelInvitation(id: string): Promise<void> {
    await api.post(`/invitations/${id}/cancel`);
  }

  async resendInvitation(id: string, expiresInDays?: number): Promise<Invitation> {
    const response = await api.post(`/invitations/${id}/resend`, { expiresInDays });
    return response.data;
  }
}

export const invitationService = new InvitationService();
export default invitationService;
