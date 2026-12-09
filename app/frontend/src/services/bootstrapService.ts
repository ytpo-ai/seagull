import api from '../lib/axios';

export type BootstrapStatus = 'uninitialized' | 'initializing' | 'migrating' | 'ready';
export type BootstrapCommandType = 'admin.init' | 'channels.init' | 'models.init' | 'roles-tools-bots.init' | 'onboarding-data.init';

export type SeedUpgradeSeverity = 'required' | 'strong-recommended' | 'recommended' | 'optional';

export interface SeedChangelogEntry {
  version: number;
  title: string;
  severity: SeedUpgradeSeverity;
  impact: string;
  changes: string[];
}

export interface SeedUpgradeInfo {
  installedVersion: number;
  currentVersion: number;
  recommendation: SeedUpgradeSeverity;
  pending: SeedChangelogEntry[];
}

export interface BootstrapStepState {
  status?: string;
  error?: string;
  imported?: number;
  total?: number;
}

export interface BootstrapStatusResponse {
  status: BootstrapStatus;
  seedManifestVersion?: number;
  currentManifestVersion: number;
  upgrade?: SeedUpgradeInfo | null;
  steps?: Record<string, BootstrapStepState>;
  defaultModelId?: string;
  installedTeamTemplate?: string;
}

export interface BootstrapModelItem {
  id: string;
  name: string;
  provider: string;
}

export interface BootstrapModelListResponse {
  items: BootstrapModelItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface BootstrapTeamBot {
  roleCode: string;
  name: string;
  roleName: string;
  roleDescription: string;
  tier: string;
}

export interface BootstrapTeamTemplateResponse {
  team: string;
  bots: BootstrapTeamBot[];
}

export interface BootstrapSummary {
  bots: number;
  skills: number;
  tools: number;
  projects: number;
  tasks: number;
}

class BootstrapService {
  async getStatus(): Promise<BootstrapStatusResponse> {
    const response = await api.get('/bootstrap/status');
    return response.data as BootstrapStatusResponse;
  }

  async listModels(params?: {
    keyword?: string;
    provider?: string;
    page?: number;
    pageSize?: number;
  }): Promise<BootstrapModelListResponse> {
    const response = await api.get('/bootstrap/models', { params });
    return response.data as BootstrapModelListResponse;
  }

  async getTeamTemplate(team: string): Promise<BootstrapTeamTemplateResponse> {
    const response = await api.get(`/bootstrap/team/${team}`);
    return response.data as BootstrapTeamTemplateResponse;
  }

  async getSummary(): Promise<BootstrapSummary> {
    const response = await api.get('/bootstrap/summary');
    return response.data as BootstrapSummary;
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
