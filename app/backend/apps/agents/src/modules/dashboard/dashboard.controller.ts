import { Controller, Get, Query } from '@nestjs/common';
import { DashboardService, DashboardOverview, DashboardCheckin } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('overview')
  getOverview(): Promise<DashboardOverview> {
    return this.dashboardService.getOverview();
  }

  @Get('checkins')
  getCheckins(@Query('limit') limit?: string): Promise<DashboardCheckin[]> {
    return this.dashboardService.getCheckins(limit ? Number(limit) : undefined);
  }
}
