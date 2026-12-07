import api from './api';
import { Skill } from '../types';

export interface SkillPagedResponse {
  items: Skill[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface SkillDocChange {
  slug: string;
  name: string;
  fileName: string;
  filePath: string;
  changeType: 'new' | 'updated';
  changedFields: string[];
}

export interface SkillDocChangeSet {
  scanned: number;
  unchanged: number;
  changes: SkillDocChange[];
}

export interface SkillDocSyncResult {
  scanned: number;
  inserted: number;
  updated: number;
  skipped: number;
  failed: number;
  synced: string[];
}

export const skillService = {
  async getSkills(filters?: { status?: string; category?: string; search?: string }): Promise<Skill[]> {
    const response = await api.get('/skills', { params: filters });
    return response.data;
  },

  async getSkillsPaged(filters?: {
    status?: string;
    category?: string;
    projectId?: string;
    search?: string;
    sort?: 'updatedAt' | 'name' | 'category';
    order?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }): Promise<SkillPagedResponse> {
    const response = await api.get('/skills', { params: filters });
    return response.data;
  },

  async createSkill(payload: Partial<Skill> & { name: string; description: string }): Promise<Skill> {
    const response = await api.post('/skills', payload);
    return response.data;
  },

  async parseSkillDoc(input: {
    content?: string;
    filePath?: string;
    url?: string;
  }): Promise<{
    slug?: string;
    name?: string;
    description?: string;
    category?: string;
    tags?: string[];
    projectId?: string;
    status?: Skill['status'];
    metadata?: Record<string, any>;
    content?: string;
    contentType?: string;
    builtinForAllBots?: boolean;
    deployToExecutor?: boolean;
    sourceHash: string;
    raw?: string;
  }> {
    const response = await api.post('/skills/parse', input);
    return response.data;
  },

  async updateSkill(skillId: string, payload: Partial<Skill>): Promise<Skill> {
    const normalizedPayload: Record<string, unknown> = { ...payload };
    if (Object.prototype.hasOwnProperty.call(payload, 'promptTemplateRef') && payload.promptTemplateRef === undefined) {
      normalizedPayload.promptTemplateRef = null;
    }
    const response = await api.put(`/skills/${skillId}`, normalizedPayload);
    return response.data;
  },

  async getSkillById(skillId: string, options?: { includeContent?: boolean; includeMetadata?: boolean }): Promise<Skill> {
    const response = await api.get(`/skills/${skillId}`, {
      params: {
        includeContent: options?.includeContent ? 'true' : undefined,
        includeMetadata: options?.includeMetadata ? 'true' : undefined,
      },
    });
    return response.data;
  },

  async deleteSkill(skillId: string): Promise<boolean> {
    await api.delete(`/skills/${skillId}`);
    return true;
  },

  async assignSkillToAgent(payload: {
    agentId: string;
    skillId: string;
    enabled?: boolean;
  }): Promise<{ agentId: string; skillId: string; enabled: boolean; skills: string[] }> {
    const response = await api.post('/skills/assign', payload);
    return response.data;
  },

  async getAgentSkills(agentId: string): Promise<Array<{ skillId: string; skill: Skill | null }>> {
    const response = await api.get(`/skills/agents/${agentId}`);
    return response.data;
  },

  async getSkillAgents(skillId: string): Promise<Array<{ id: string; name: string }>> {
    const response = await api.get(`/skills/skills/${skillId}/agents`);
    return response.data;
  },

  async getAllSkillAgents(): Promise<Record<string, Array<{ agentId: string; agentName: string }>>> {
    const response = await api.get('/skills/all-skill-agents');
    return response.data;
  },

  async detectDocChanges(): Promise<SkillDocChangeSet> {
    const response = await api.get('/skills/docs/changes');
    return response.data;
  },

  async syncDocs(slugs?: string[]): Promise<SkillDocSyncResult> {
    const response = await api.post('/skills/docs/sync', { slugs });
    return response.data;
  },

  async reviewSkill(skillId: string, action: 'promote' | 'reject'): Promise<Skill> {
    const response = await api.post(`/skills/${skillId}/review`, { action });
    return response.data;
  },

  async deprecateSkill(skillId: string): Promise<Skill> {
    const response = await api.post(`/skills/${skillId}/deprecate`);
    return response.data;
  },

  async synthesizeSkill(payload: {
    name: string;
    description: string;
    content?: string;
    category?: string;
    tags?: string[];
    refRunIds?: string[];
  }): Promise<Skill> {
    const response = await api.post('/skills/synthesize', payload);
    return response.data;
  },
};
