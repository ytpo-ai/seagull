import api from './api';

export interface DashboardPeriodMetrics {
  tasks: number;
  tokens: number;
}

export interface DashboardBotRow {
  botId: string;
  botName: string;
  today: DashboardPeriodMetrics;
  week: DashboardPeriodMetrics;
  month: DashboardPeriodMetrics;
}

export interface DashboardOverview {
  counts: { runningTasks: number };
  totals: {
    today: DashboardPeriodMetrics;
    week: DashboardPeriodMetrics;
    month: DashboardPeriodMetrics;
  };
  byBot: DashboardBotRow[];
}

export const dashboardService = {
  async getOverview(): Promise<DashboardOverview> {
    const res = await api.get('/dashboard/overview');
    return res.data;
  },
};
