import api from './api';

export interface DashboardPeriodMetrics {
  tasks: number;
  tokens: number;
}

export interface DashboardTotalsMetrics extends DashboardPeriodMetrics {
  accepted: number;
  assigned: number;
}

export interface DashboardBotRow {
  botId: string;
  botName: string;
  today: DashboardPeriodMetrics;
  week: DashboardPeriodMetrics;
  month: DashboardPeriodMetrics;
}

export interface DashboardOverview {
  counts: { executing: number; pendingReview: number };
  totals: {
    today: DashboardTotalsMetrics;
    week: DashboardTotalsMetrics;
    month: DashboardTotalsMetrics;
  };
  byBot: DashboardBotRow[];
}

export interface DashboardCheckin {
  id: string;
  botName: string;
  executor: string;
  checkedInAt: string | null;
}

export const dashboardService = {
  async getOverview(): Promise<DashboardOverview> {
    const res = await api.get('/dashboard/overview');
    return res.data;
  },
  async getCheckins(): Promise<DashboardCheckin[]> {
    const res = await api.get('/dashboard/checkins');
    return res.data;
  },
};
