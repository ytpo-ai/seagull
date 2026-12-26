import { ForbiddenException } from '@nestjs/common';
import { ConnectorGatewayService, RockReportEvent } from './connector-gateway.service';

describe('ConnectorGatewayService', () => {
  function buildService(overrides: {
    seatClaimService?: any;
    sessionService?: any;
    eventService?: any;
    workQueueService?: any;
    internalApiClient?: any;
    agentSessionModel?: any;
  } = {}) {
    const seatClaimService = overrides.seatClaimService || {
      assertOwnedBy: async () => undefined,
      listByEmployee: async () => [{ agentBotId: 'bot-1', employeeId: 'emp-a', claimedAt: '2026-11-14T00:00:00Z' }],
      listEmployeeBotIds: async () => ['bot-1'],
    };
    const sessionService = overrides.sessionService || {
      findSession: async () => ({ sessionId: 's1', agentId: 'bot-1' }),
      ensureSession: async () => ({ sessionId: 's1', agentId: 'bot-1' }),
    };
    const eventService = overrides.eventService || {
      ingest: async () => ({ accepted: 1, duplicates: 0, rejected: 0, eventIds: ['e1'] }),
    };
    const workQueueService = overrides.workQueueService || {
      listForEmployee: async () => [{ id: 'w1', type: 'task', title: 'T', executorId: 'bot-1', status: 'pending' }],
      listPoolTasks: async () => [],
      resolveSkillNames: async () => new Map<string, string>(),
    };
    const internalApiClient = overrides.internalApiClient || {
      listProjects: async () => [],
    };
    const agentSessionModel = overrides.agentSessionModel || {
      findOne: () => ({ select: () => ({ lean: () => ({ exec: async () => null }) }) }),
    };
    return new ConnectorGatewayService(
      seatClaimService,
      sessionService,
      eventService,
      workQueueService,
      internalApiClient,
      agentSessionModel,
    );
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

  it('归属校验失败：单事件被拒绝，不阻断整批', async () => {
    const service = buildService({
      seatClaimService: {
        assertOwnedBy: async () => {
          throw new ForbiddenException("Bot 'bot-1' is claimed by 'emp-a', not 'emp-b'");
        },
        listByEmployee: async () => [],
      },
    });
    const result = await service.report([makeEvent()], { employeeId: 'emp-b', connectorClientId: 'client-1' });
    expect(result.accepted).toBe(0);
    expect(result.rejected).toBe(1);
  });

  it('混批上报：旧身份事件被拒、正确身份事件照常入库', async () => {
    const ingested: any[] = [];
    const service = buildService({
      seatClaimService: {
        assertOwnedBy: async (_agentBotId: string, employeeId: string) => {
          if (employeeId === 'emp-b') {
            throw new ForbiddenException("Bot 'bot-1' is claimed by 'emp-a', not 'emp-b'");
          }
        },
        listByEmployee: async () => [],
      },
      eventService: {
        ingest: async (agentBotId: string, sessionId: string, events: any[], provenance: any) => {
          ingested.push({ agentBotId, sessionId, events, provenance });
          return { accepted: 1, duplicates: 0, rejected: 0, eventIds: [events[0].eventId] };
        },
      },
    });
    const result = await service.report(
      [
        makeEvent({ eventId: 'e1', employeeId: 'emp-b' }),
        makeEvent({ eventId: 'e2', employeeId: 'emp-a' }),
      ],
      { employeeId: 'emp-a', connectorClientId: 'client-1' },
    );
    expect(result.rejected).toBe(1);
    expect(result.accepted).toBe(1);
    expect(ingested).toHaveLength(1);
    expect(ingested[0].events[0].eventId).toBe('e2');
    expect(ingested[0].provenance.employeeId).toBe('emp-a');
  });

  it('批量上报：单条归属失败仅拒绝该条，其余正常入库', async () => {
    const ingested: string[] = [];
    const service = buildService({
      seatClaimService: {
        assertOwnedBy: async (agentBotId: string) => {
          if (agentBotId === 'bad-bot') throw new ForbiddenException(`Bot 'bad-bot' is not owned`);
        },
        listByEmployee: async () => [],
      },
      sessionService: {
        findSession: async (sessionId: string) => (sessionId === 'bad-sess' ? { sessionId, agentId: 'bad-bot' } : { sessionId, agentId: 'bot-1' }),
        ensureSession: async () => ({ sessionId: 's1', agentId: 'bot-1' }),
      },
      eventService: {
        ingest: async (agentBotId: string, _sessionId: string, events: any[]) => {
          ingested.push(events[0].eventId);
          return { accepted: 1, duplicates: 0, rejected: 0, eventIds: [events[0].eventId] };
        },
      },
    });
    const result = await service.report(
      [makeEvent({ eventId: 'good', sessionId: 'good-sess' }), makeEvent({ eventId: 'bad', sessionId: 'bad-sess' })],
      { employeeId: 'emp-a', connectorClientId: 'client-1' },
    );
    expect(result.accepted).toBe(1);
    expect(result.rejected).toBe(1);
    expect(ingested).toEqual(['good']);
  });

  it('session 不存在 → 自动兜底建 session（不再 reject）', async () => {
    const ensured: Array<{ agentId: string; sessionId: string }> = [];
    const service = buildService({
      sessionService: {
        findSession: async () => null,
        ensureSession: async (agentId: string, sessionId: string) => { ensured.push({ agentId, sessionId }); },
      },
    });
    const result = await service.report([makeEvent()], { employeeId: 'emp-a', connectorClientId: 'client-1' });
    expect(result.rejected).toBe(0);
    expect(result.accepted).toBe(1);
    // chat 直连会话：sessionId 即 agent bot id（兜底解析）
    expect(ensured).toEqual([{ agentId: 's1', sessionId: 's1' }]);
  });

  it('session 不存在但事件带 agentBotId（cloud-llm-adapter 路径）→ 按 agentBotId 归属', async () => {
    const ensured: Array<{ agentId: string; sessionId: string }> = [];
    const ingested: any[] = [];
    const service = buildService({
      sessionService: {
        findSession: async () => null,
        ensureSession: async (agentId: string, sessionId: string) => { ensured.push({ agentId, sessionId }); },
      },
      eventService: {
        ingest: async (agentBotId: string, sessionId: string, events: any[], provenance: any) => {
          ingested.push({ agentBotId, sessionId, events, provenance });
          return { accepted: 1, duplicates: 0, rejected: 0, eventIds: [events[0].eventId] };
        },
      },
    });
    // DSH 会话 id 与 agent-bot id 不同（path① 委托器会话）：事件携带 agentBotId 时优先用它
    const event = makeEvent({ sessionId: 'dshtest-123', agentBotId: 'bot-1' });
    const result = await service.report([event], { employeeId: 'emp-a', connectorClientId: 'client-1' });
    expect(result.rejected).toBe(0);
    expect(ensured).toEqual([{ agentId: 'bot-1', sessionId: 'dshtest-123' }]);
    expect(ingested[0].agentBotId).toBe('bot-1');
  });

  it('session 不存在且事件无 agentBotId → 按已入库 agent_sessions.ownerId 归属（专属助理会话恢复）', async () => {
    const ensured: Array<{ agentId: string; sessionId: string }> = [];
    const service = buildService({
      sessionService: {
        findSession: async () => null,
        ensureSession: async (agentId: string, sessionId: string) => { ensured.push({ agentId, sessionId }); },
      },
      agentSessionModel: {
        findOne: () => ({ select: () => ({ lean: () => ({ exec: async () => ({ ownerId: 'assistant-1' }) }) }) }),
      },
    });
    // 旧版 gateway-reporter 缓冲事件缺 agentBotId：从 llm-proxy 已建 agent_sessions.ownerId 反查 bot
    const event = makeEvent({ sessionId: 'runner-detect-123', agentBotId: undefined });
    const result = await service.report([event], { employeeId: 'emp-a', connectorClientId: 'client-1' });
    expect(result.rejected).toBe(0);
    expect(ensured).toEqual([{ agentId: 'assistant-1', sessionId: 'runner-detect-123' }]);
  });

  it('下发认领关系：返回 { claims } 契约', async () => {
    const service = buildService();
    const result = await service.syncClaims('emp-a');
    expect(result.claims).toEqual([{ agentBotId: 'bot-1', employeeId: 'emp-a', claimedAt: '2026-11-14T00:00:00Z' }]);
  });

  it('pollProjects：合并员工可见项目的 botAuthKey（缺 key 的项目不携带）', async () => {
    const service = buildService({
      internalApiClient: {
        listProjects: async () => [
          { id: 'proj-1', name: 'P1', slug: 'p1' },
          { id: 'proj-2', name: 'P2', slug: 'p2' },
        ],
        listProjectSecrets: async () => [
          { id: 'proj-1', botAuthKey: 'sk-proj-abc' },
        ],
      },
    });
    const result = await service.pollProjects('emp-a');
    expect(result.projects).toEqual([
      { id: 'proj-1', name: 'P1', slug: 'p1', botAuthKey: 'sk-proj-abc' },
      { id: 'proj-2', name: 'P2', slug: 'p2' },
    ]);
  });

  it('反向推送任务：按员工可见 bot 集合拉取工作队列并透传 employeeId', async () => {
    let ownersArg: string[] | undefined;
    let employeeArg: string | undefined;
    const service = buildService({
      workQueueService: {
        listForEmployee: async (owners: string[], employeeId: string) => {
          ownersArg = owners;
          employeeArg = employeeId;
          return [{ id: 'w1', type: 'task', title: 'T', executorId: 'bot-1', status: 'pending' }];
        },
        listPoolTasks: async () => [],
        resolveSkillNames: async () => new Map<string, string>(),
      },
    });
    const result = await service.pollTasks('emp-a');
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0].executorId).toBe('bot-1');
    expect(ownersArg).toEqual(['bot-1']);
    expect(employeeArg).toBe('emp-a');
  });

  it('反向推送任务：合并员工可见项目内的任务池（未分配任务）', async () => {
    let poolArg: string[] | undefined;
    const service = buildService({
      internalApiClient: {
        listProjects: async () => [
          { id: 'proj-1', name: 'P1', slug: 'p1' },
          { id: 'proj-2', name: 'P2', slug: 'p2' },
        ],
      },
      workQueueService: {
        listForEmployee: async () => [
          { id: 'w1', type: 'task', title: 'T', executorId: 'bot-1', status: 'pending' },
        ],
        listPoolTasks: async (projectIds: string[]) => {
          poolArg = projectIds;
          return [{ id: 'w2', type: 'task', title: 'Pool', executorId: null, status: 'pending', projectId: 'proj-1' }];
        },
        resolveSkillNames: async () => new Map<string, string>(),
      },
    });
    const result = await service.pollTasks('emp-a');
    expect(poolArg).toEqual(['proj-1', 'proj-2']);
    expect(result.tasks.map((t) => t.id)).toEqual(['w1', 'w2']);
    expect(result.tasks[1].executorId).toBeNull();
  });

  it('反向推送任务：可见项目拉取失败时降级为空任务池（仍下发已归属任务）', async () => {
    const service = buildService({
      internalApiClient: {
        listProjects: async () => {
          throw new Error('projects_api_request_failed');
        },
      },
      workQueueService: {
        listForEmployee: async () => [
          { id: 'w1', type: 'task', title: 'T', executorId: 'bot-1', status: 'pending' },
        ],
        listPoolTasks: async () => [],
        resolveSkillNames: async () => new Map<string, string>(),
      },
    });
    const result = await service.pollTasks('emp-a');
    expect(result.tasks.map((t) => t.id)).toEqual(['w1']);
  });

  it('反向推送任务：解析技能 id 为 {id, name}', async () => {
    const service = buildService({
      workQueueService: {
        listForEmployee: async () => [
          { id: 'w1', type: 'task', title: 'T', executorId: 'bot-1', status: 'pending', skills: ['sk-1', 'sk-2'] },
        ],
        listPoolTasks: async () => [],
        resolveSkillNames: async (ids: string[]) => new Map(ids.map((id) => [id, `name-${id}`])),
      },
    });
    const result = await service.pollTasks('emp-a');
    expect(result.tasks[0].skills).toEqual([
      { id: 'sk-1', name: 'name-sk-1' },
      { id: 'sk-2', name: 'name-sk-2' },
    ]);
  });

  it('反向推送任务：toTaskDto 透出 number/tags/history（含操作后状态，REQ-0263）', async () => {
    const service = buildService({
      workQueueService: {
        listForEmployee: async () => [
          {
            id: 'w1',
            type: 'task',
            number: 'p1-A0001',
            title: 'T',
            description: '',
            executorId: 'bot-1',
            status: 'in-progress',
            tags: ['backend', 'urgent'],
            history: [
              {
                from: 'emp-a',
                to: 'bot-1',
                action: 'assigned',
                at: '2026-12-24T10:00:00.000Z',
                source: 'human-api',
                actorType: 'human',
                actorId: 'emp-a',
                note: '',
                status: 'in-progress',
              },
            ],
          },
        ],
        listPoolTasks: async () => [],
        resolveSkillNames: async () => new Map<string, string>(),
      },
    });
    const result = await service.pollTasks('emp-a');
    expect(result.tasks[0].number).toBe('p1-A0001');
    expect(result.tasks[0].tags).toEqual(['backend', 'urgent']);
    expect(result.tasks[0].history).toEqual([
      {
        from: 'emp-a',
        to: 'bot-1',
        action: 'assigned',
        at: '2026-12-24T10:00:00.000Z',
        source: 'human-api',
        actorType: 'human',
        actorId: 'emp-a',
        note: '',
        status: 'in-progress',
      },
    ]);
  });

  it('执行任务：分配员工可见 bot 并进入 in-progress', async () => {
    let runArg: string | undefined;
    let runOwner: string | undefined;
    const service = buildService({
      seatClaimService: {
        assertClaimedBy: async () => undefined,
        listByEmployee: async () => [],
        listEmployeeBotIds: async () => ['bot-1'],
      },
      workQueueService: {
        listForEmployee: async () => [],
        run: async (id: string, executorId: string) => {
          runArg = id;
          runOwner = executorId;
          return { id, type: 'task', title: 'T', description: '', status: 'in-progress', executorId };
        },
        resolveSkillNames: async () => new Map<string, string>(),
      },
    });
    const result = await service.runTask('w1', 'emp-a', 'bot-1');
    expect(result.status).toBe('in-progress');
    expect(result.executorId).toBe('bot-1');
    expect(runArg).toBe('w1');
    expect(runOwner).toBe('bot-1');
  });

  it('执行任务：bot 不属于员工可见集合 → 403', async () => {
    const service = buildService({
      seatClaimService: {
        assertClaimedBy: async () => undefined,
        listByEmployee: async () => [],
        listEmployeeBotIds: async () => ['bot-1'],
      },
    });
    await expect(service.runTask('w1', 'emp-a', 'bot-2')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('预分配任务：调用 assign 保持 pending 并写 executorId（不调用 run）', async () => {
    let assignArgs: { id: string; executorId: string } | undefined;
    let runCalled = false;
    const service = buildService({
      seatClaimService: {
        listByEmployee: async () => [],
        listEmployeeBotIds: async () => ['bot-1'],
      },
      workQueueService: {
        listForEmployee: async () => [],
        assign: async (id: string, executorId: string) => {
          assignArgs = { id, executorId };
          return { id, type: 'task', title: 'T', description: '', status: 'pending', executorId };
        },
        run: async () => {
          runCalled = true;
          return null;
        },
        resolveSkillNames: async () => new Map<string, string>(),
      },
    });
    const result = await service.assignTask('w1', 'emp-a', 'bot-1');
    expect(assignArgs).toEqual({ id: 'w1', executorId: 'bot-1' });
    expect(runCalled).toBe(false);
    expect(result.status).toBe('pending');
    expect(result.executorId).toBe('bot-1');
  });

  it('预分配任务：bot 不属于员工可见集合 → 403 且不写任务', async () => {
    const assign = jest.fn();
    const service = buildService({
      seatClaimService: {
        listByEmployee: async () => [],
        listEmployeeBotIds: async () => ['bot-1'],
      },
      workQueueService: {
        listForEmployee: async () => [],
        assign,
        resolveSkillNames: async () => new Map<string, string>(),
      },
    });
    await expect(service.assignTask('w1', 'emp-a', 'bot-2')).rejects.toBeInstanceOf(ForbiddenException);
    expect(assign).not.toHaveBeenCalled();
  });

  it('提交验收：bot-completed → awaiting-review（委托 workQueueService.submit）', async () => {
    let submitArg: string | undefined;
    const service = buildService({
      seatClaimService: {
        assertClaimedBy: async () => undefined,
        listByEmployee: async () => [],
        listEmployeeBotIds: async () => ['bot-1'],
      },
      workQueueService: {
        listForEmployee: async () => [],
        submit: async (id: string) => {
          submitArg = id;
          return { id, type: 'task', title: 'T', description: '', status: 'awaiting-review', executorId: 'bot-1' };
        },
        resolveSkillNames: async () => new Map<string, string>(),
      },
    });
    const result = await service.submitTask('w1', 'emp-a', 'bot-1');
    expect(result.status).toBe('awaiting-review');
    expect(submitArg).toBe('w1');
  });

  it('需继续：awaiting-review → in-progress', async () => {
    let continueArg: string | undefined;
    const service = buildService({
      seatClaimService: {
        assertClaimedBy: async () => undefined,
        listByEmployee: async () => [],
        listEmployeeBotIds: async () => ['bot-1'],
      },
      workQueueService: {
        listForEmployee: async () => [],
        continue: async (id: string) => {
          continueArg = id;
          return { id, type: 'task', title: 'T', description: '', status: 'in-progress', executorId: 'bot-1' };
        },
        resolveSkillNames: async () => new Map<string, string>(),
      },
    });
    const result = await service.continueTask('w1', 'emp-a', 'bot-1');
    expect(result.status).toBe('in-progress');
    expect(continueArg).toBe('w1');
  });

  it('验收：accept 委托 workQueueService.accept（assignee 权限由领域服务强制）', async () => {
    let acceptBy: string | undefined;
    const service = buildService({
      workQueueService: {
        listForEmployee: async () => [],
        accept: async (id: string, by: string) => {
          acceptBy = by;
          return { id, type: 'task', title: 'T', description: '', status: 'done', executorId: 'bot-1', resolution: 'accepted' };
        },
        resolveSkillNames: async () => new Map<string, string>(),
      },
    });
    const result = await service.reviewTask('w1', 'emp-a', 'accepted', 'looks good');
    expect(result.status).toBe('done');
    expect(result.resolution).toBe('accepted');
    expect(acceptBy).toBe('emp-a');
  });

  it('验收：reject 委托 workQueueService.reject', async () => {
    const service = buildService({
      workQueueService: {
        listForEmployee: async () => [],
        reject: async (id: string) => ({ id, type: 'task', title: 'T', description: '', status: 'done', executorId: 'bot-1', resolution: 'rejected' }),
        resolveSkillNames: async () => new Map<string, string>(),
      },
    });
    const result = await service.reviewTask('w1', 'emp-a', 'rejected', 'redo');
    expect(result.status).toBe('done');
    expect(result.resolution).toBe('rejected');
  });

  it('注册会话：员工可见 bot 注册成功；越权 bot 拒绝', async () => {
    let registered: { agentId: string; sessionId: string } | undefined;
    const service = buildService({
      seatClaimService: {
        assertClaimedBy: async () => undefined,
        listByEmployee: async () => [],
        listEmployeeBotIds: async () => ['bot-1'],
      },
      sessionService: {
        findSession: async () => null,
        registerSession: async (agentId: string, sessionId: string) => { registered = { agentId, sessionId } },
      },
    });
    const result = await service.registerSession('emp-a', 'bot-1', 'sess-1');
    expect(result).toEqual({ sessionId: 'sess-1', agentId: 'bot-1' });
    expect(registered).toEqual({ agentId: 'bot-1', sessionId: 'sess-1' });
    await expect(service.registerSession('emp-a', 'bot-2', 'sess-1')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
