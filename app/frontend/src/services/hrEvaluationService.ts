import api from './api';

export interface EvaluationDimensions {
  quality: number;
  costEfficiency: number;
  timeEfficiency: number;
}

export interface AgentRunEvaluation {
  id: string;
  agentId: string;
  runId?: string;
  evaluator: 'human' | 'hr-bot';
  dimensions: EvaluationDimensions;
  overall: number;
  feedback?: {
    modelSuggestion?: string;
    memoryWeightAdjust?: Array<{ memoryId: string; delta: number; outcomeScore: number }>;
  };
  periodFrom?: string;
  periodTo?: string;
  createdAt?: string;
}

export interface EvaluationListResponse {
  items: AgentRunEvaluation[];
  total: number;
  page: number;
  pageSize: number;
}

export const hrEvaluationService = {
  async list(agentId?: string, page?: number, pageSize?: number): Promise<EvaluationListResponse> {
    const response = await api.get('/hr/evaluations', { params: { agentId, page, pageSize } });
    return response.data;
  },
};
