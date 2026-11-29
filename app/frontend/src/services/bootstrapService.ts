import api from '../lib/axios';

export type BootstrapStatus = 'uninitialized' | 'initializing' | 'migrating' | 'ready';
export type BootstrapCommandType = 'admin.init' | 'channels.init' | 'models.init' | 'roles-tools-bots.init';

export interface BootstrapStatusResponse {
  status: BootstrapStatus;
  seedManifestVersion?: number;
  currentManifestVersion: number;
  steps?: Record<string, { status?: string; error?: string }>;
  defaultModelId?: string;
  installedTeamTemplate?: string;
}

class BootstrapService {
  async getStatus(): Promise<BootstrapStatusResponse> {
    const response = await api.get('/bootstrap/status');
    return response.data as BootstrapStatusResponse;
  }

  async dispatch(
    commandType: BootstrapCommandType,
    payload?: Record<string, unknown>,
  ): Promise<{ requestId: string; accepted: boolean }> {
    const response = await api.post('/bootstrap/commands', { commandType, payload });
    return response.data as { requestId: string; accepted: boolean };
  }
}

export const bootstrapService = new BootstrapService();
