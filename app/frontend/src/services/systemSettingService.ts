import api from '../lib/axios';

export interface SystemSettings {
  requireMfa: boolean;
}

class SystemSettingService {
  async getSystemSettings(): Promise<SystemSettings> {
    const response = await api.get('/system-settings');
    return response.data as SystemSettings;
  }

  async updateSystemSettings(data: { requireMfa: boolean }): Promise<SystemSettings> {
    const response = await api.put('/system-settings', data);
    return response.data as SystemSettings;
  }
}

export const systemSettingService = new SystemSettingService();
export default systemSettingService;
