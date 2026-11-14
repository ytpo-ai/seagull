import { ForbiddenException } from '@nestjs/common';
import { ConnectorGatewayService, RockReportEvent } from './connector-gateway.service';

describe('ConnectorGatewayService', () => {
  function buildService(overrides: {
    seatClaimService?: any;
    sessionService?: any;
    eventService?: any;
    workQueueService?: any;
  } = {}) {
    const seatClaimService = overrides.seatClaimService || {
      assertClaimedBy: async () => undefined,
      listByEmployee: async () => [{ agentBotId: 'bot-1', employeeId: 'emp-a', claimedAt: '2026-11-14T00:00:00Z' }],
    };
    const sessionService = overrides.sessionService || {
      findSession: async () => ({ sessionId: 's1', agentId: 'bot-1' }),
    };
    const eventService = overrides.eventService || {
      ingest: async () => ({ accepted: 1, duplicates: 0, rejected: 0, eventIds: ['e1'] }),
    };
    const workQueueService = overrides.workQueueService || {
      listByOwners: async () => [{ id: 'w1', type: 'task', title: 'T', owner: 'bot-1', status: 'pending' }],
    };
    return new ConnectorGatewayService(seatClaimService, sessionService, eventService, workQueueService);
  }

  function makeEvent(overrides: Partial<RockReportEvent> = {}): RockReportEvent {
    return {
      eventId: 'e1',
      sessionId: 's1',
      type: 'tool.call',
      timestamp: '2026-11-14T00:00:00Z',
      connectorClientId: 'client-1',
      relayed: true,
      ...overrides,
    };
  }

  it('接收上报：认领校验通过后路由入库并带溯源', async () => {
    const ingested: any[] = [];
    const service = buildService({
      eventService: {
        ingest: async (agentBotId: string, sessionId: string, events: any[], provenance: any) => {
          ingested.push({ agentBotId, sessionId, events, provenance });
          return { accepted: 1, duplicates: 0, rejected: 0, eventIds: [events[0].eventId] };
        },
      },
    });
    const result = await service.report([makeEvent()], { employeeId: 'emp-a', connectorClientId: 'client-1' });
    expect(result.accepted).toBe(1);
    expect(ingested[0].agentBotId).toBe('bot-1');
    expect(ingested[0].provenance).toEqual({ employeeId: 'emp-a', connectorClientId: 'client-1', relayed: true });
  });

  it('认领校验失败抛 403（转发路径强制）', async () => {
    const service = buildService({
      seatClaimService: {
        assertClaimedBy: async () => {
          throw new ForbiddenException("Bot 'bot-1' is claimed by 'emp-a', not 'emp-b'");
        },
        listByEmployee: async () => [],
      },
    });
    await expect(
      service.report([makeEvent()], { employeeId: 'emp-b', connectorClientId: 'client-1' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('session 不存在的事件计 rejected', async () => {
    const service = buildService({
      sessionService: { findSession: async () => null },
    });
    const result = await service.report([makeEvent()], { employeeId: 'emp-a', connectorClientId: 'client-1' });
    expect(result.rejected).toBe(1);
    expect(result.accepted).toBe(0);
  });

  it('下发认领关系：返回 { claims } 契约', async () => {
    const service = buildService();
    const result = await service.syncClaims('emp-a');
    expect(result.claims).toEqual([{ agentBotId: 'bot-1', employeeId: 'emp-a', claimedAt: '2026-11-14T00:00:00Z' }]);
  });

  it('反向推送任务：按认领 bot 拉取工作队列', async () => {
    const service = buildService();
    const result = await service.pollTasks('emp-a');
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0].owner).toBe('bot-1');
  });
});
