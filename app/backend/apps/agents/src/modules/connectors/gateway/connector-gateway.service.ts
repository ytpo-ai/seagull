import { Injectable, Logger } from '@nestjs/common';
import { SeatClaimService, SeatClaimInfo } from '../seat-claim/seat-claim.service';
import { ConnectorSessionService } from '../connector-session.service';
import { ConnectorEventService } from '../connector-event.service';
import { WorkQueueService } from '../../work-queue/work-queue.service';
import type { IngestResult } from '../contracts/connector-event.types';

/** Rock 出站上报的事件信封（gateway-reporter 冻结契约）。 */
export interface RockReportEvent {
  eventId: string;
  sessionId: string;
  type: string;
  timestamp: string;
  payload?: Record<string, unknown>;
  employeeId?: string;
  connectorClientId: string;
  relayed: true;
}

/** Rock 上报时解析出的身份（员工级）。 */
export interface RockIdentity {
  employeeId: string;
  connectorClientId: string;
}

/**
 * ConnectorGateway 云端网关（REQ-002）：
 * - 接收上报：Rock 出站事件（relayed=true）→ 认领校验 → 复用 ConnectorEventService 路由。
 * - 下发认领关系：syncClaims 返回 { claims }（与 Rock seagull-identity 契约一致）。
 * - 反向推送任务：pollTasks 把 owner=agentBotId 的任务路由到认领员工。
 */
@Injectable()
export class ConnectorGatewayService {
  private readonly logger = new Logger(ConnectorGatewayService.name);

  constructor(
    private readonly seatClaimService: SeatClaimService,
    private readonly connectorSessionService: ConnectorSessionService,
    private readonly connectorEventService: ConnectorEventService,
    private readonly workQueueService: WorkQueueService,
  ) {}

  /** 接收 Rock 出站上报：逐事件解析 bot → 认领校验 → 路由入库（eventId 幂等）。 */
  async report(events: RockReportEvent[], identity: RockIdentity): Promise<IngestResult> {
    const result: IngestResult = { accepted: 0, duplicates: 0, rejected: 0, eventIds: [] };

    for (const event of events) {
      if (!event?.eventId || !event?.type || !event?.sessionId) {
        result.rejected += 1;
        continue;
      }

      const session = await this.connectorSessionService.findSession(event.sessionId);
      if (!session) {
        result.rejected += 1;
        this.logger.warn(`Report event rejected: session not found ${event.sessionId}`);
        continue;
      }

      const agentBotId = session.agentId;
      // REQ-003 认领校验：事件对应的 agent bot 确由该员工认领（转发路径强制，403 中止）。
      await this.seatClaimService.assertClaimedBy(agentBotId, identity.employeeId);

      const sub = await this.connectorEventService.ingest(agentBotId, event.sessionId, [event], {
        employeeId: identity.employeeId,
        connectorClientId: identity.connectorClientId,
        relayed: true,
      });

      result.accepted += sub.accepted;
      result.duplicates += sub.duplicates;
      result.rejected += sub.rejected;
      result.eventIds.push(...sub.eventIds);
    }

    return result;
  }

  /** 下发认领关系：员工认领的 bot 列表（Rock seagull-identity 拉取）。 */
  async syncClaims(employeeId: string): Promise<{ claims: SeatClaimInfo[] }> {
    const claims = await this.seatClaimService.listByEmployee(employeeId);
    return { claims };
  }

  /** 反向推送任务：owner=agentBotId（认领员工）的活跃工作队列条目。 */
  async pollTasks(employeeId: string): Promise<{ tasks: Array<Record<string, unknown>> }> {
    const claims = await this.seatClaimService.listByEmployee(employeeId);
    const botIds = claims.map((claim) => claim.agentBotId);
    const tasks = await this.workQueueService.listByOwners(botIds);
    return {
      tasks: tasks.map((item) => ({
        id: item.id,
        type: item.type,
        title: item.title,
        description: item.description,
        status: item.status,
        owner: item.owner,
        acceptedBy: item.acceptedBy,
        projectId: item.projectId,
        parentId: item.parentId,
      })),
    };
  }
}
