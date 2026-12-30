import { ConflictException, ForbiddenException } from '@nestjs/common';
import { SeatClaimService } from './seat-claim.service';

type Rec = { agentBotId: string; employeeId: string; claimedAt: string; boundBy?: 'creator' | 'claim' };
type AgentRec = { id: string; no?: string; name: string; roleId: string; claimable?: boolean; model?: { provider: string; model: string; name: string; providerId?: string; reasoning?: { enabled: boolean; effort?: string; verbosity?: string } }; projectId?: string };
type RoleRec = { id: string; name: string };
type ProviderRec = { _id: string; id?: string; name: string; presetKey?: string; type: string; baseUrl: string; endpoints?: Record<string, { baseUrl: string }> };

describe('SeatClaimService', () => {
  function buildModel() {
    const store = new Map<string, Rec>();
    const makeDoc = (rec: Rec) => ({
      ...rec,
      deleteOne: async () => {
        store.delete(rec.agentBotId);
      },
    });

    const findOneQuery = (rec: Rec | null) => ({
      exec: async () => (rec ? makeDoc(rec) : null),
      lean: () => ({ exec: async () => (rec ? { ...rec } : null) }),
    });

    const model: any = {
      findOne: ({ agentBotId }: { agentBotId: string }) => findOneQuery(store.get(agentBotId) ?? null),
      create: async (input: Rec) => {
        if (store.has(input.agentBotId)) {
          throw Object.assign(new Error('dup'), { code: 11000 });
        }
        store.set(input.agentBotId, input);
        return makeDoc(input);
      },
      findOneAndUpdate: (
        filter: { agentBotId: string; employeeId?: string },
        update: { $set: { employeeId: string; claimedAt: string; boundBy?: 'creator' | 'claim' } },
      ) => {
        const rec = store.get(filter.agentBotId);
        const match = rec && (!filter.employeeId || rec.employeeId === filter.employeeId);
        if (!match) {
          return { exec: async () => null };
        }
        const next: Rec = {
          ...rec!,
          employeeId: update.$set.employeeId,
          claimedAt: update.$set.claimedAt,
          ...(update.$set.boundBy ? { boundBy: update.$set.boundBy } : {}),
        };
        store.set(filter.agentBotId, next);
        return { exec: async () => makeDoc(next) };
      },
      find: (filter: { employeeId?: string } = {}) => {
        const employeeId = filter?.employeeId;
        return {
          sort: () => ({
            lean: () => ({
              exec: async () =>
                [...store.values()].filter((rec) => !employeeId || rec.employeeId === employeeId),
            }),
          }),
        };
      },
    };

    // Agent / role stores used only by the claim-list enrichment.
    const agents = new Map<string, AgentRec>();
    const roles = new Map<string, RoleRec>();
    const employees = new Map<string, { id: string; exclusiveAssistantAgentId?: string; aiProxyAgentId?: string }>();

    const agentModel: any = {
      find: () => ({
        lean: () => ({ exec: async () => [...agents.values()].map((agent) => ({ ...agent })) }),
      }),
      findOne: (filter: { id?: string; no?: string } = {}) => {
        const id = String(filter?.id ?? '');
        const no = String(filter?.no ?? '');
        const agent = [...agents.values()].find((entry) => (id && entry.id === id) || (no && entry.no === no));
        return { lean: () => ({ exec: async () => (agent ? { ...agent } : null) }) };
      },
    };
    const agentRoleModel: any = {
      find: () => ({
        lean: () => ({ exec: async () => [...roles.values()].map((role) => ({ ...role })) }),
      }),
      findOne: (filter: { id?: string } = {}) => {
        const id = String(filter?.id ?? '');
        const role = [...roles.values()].find((entry) => entry.id === id);
        return { lean: () => ({ exec: async () => (role ? { ...role } : null) }) };
      },
    };
    const employeeModel: any = {
      findOne: (filter: { id?: string } = {}) => {
        const id = String(filter?.id ?? '');
        const employee = employees.get(id);
        return {
          select: () => ({ lean: () => ({ exec: async () => (employee ? { ...employee } : null) }) }),
        };
      },
    };

    const providers = new Map<string, ProviderRec>();
    const matchesProviderFilter = (provider: ProviderRec, filter: Record<string, any>): boolean => {
      if (filter.$or) return filter.$or.some((part: Record<string, any>) => matchesProviderFilter(provider, part));
      if (filter.id !== undefined) return filter.id.$in.map(String).includes(String(provider.id ?? ''));
      if (filter._id !== undefined) return filter._id.$in.map(String).includes(String(provider._id ?? ''));
      if (filter.presetKey !== undefined) return filter.presetKey.$in.includes(String(provider.presetKey ?? ''));
      if (filter.name !== undefined) return filter.name.$in.some((re: RegExp) => re.test(String(provider.name ?? '')));
      return true;
    };
    const providerModel: any = {
      find: (filter: Record<string, any> = {}) => ({
        lean: () => ({ exec: async () => [...providers.values()].filter((provider) => matchesProviderFilter(provider, filter)).map((provider) => ({ ...provider })) }),
      }),
      findById: (id: string) => ({
        lean: () => ({ exec: async () => (providers.has(String(id)) ? { ...providers.get(String(id))! } : null) }),
      }),
    };

    const connectorSessionModel: any = { exists: async () => null };
    const agentSessionModel: any = { exists: async () => null };
    const llmLogModel: any = { exists: async () => null };

    return {
      model,
      agentModel,
      agentRoleModel,
      employeeModel,
      providerModel,
      connectorSessionModel,
      agentSessionModel,
      llmLogModel,
      store,
      agents,
      roles,
      employees,
      providers,
    };
  }

  function buildService() {
    const fixtures = buildModel();
    const internalApiClient: any = {
      getEmployeeOnboarding: async () => null,
      listProjects: async () => [{ id: 'proj-a' }],
    };
    const service = new SeatClaimService(
      fixtures.model,
      fixtures.agentModel,
      fixtures.agentRoleModel,
      fixtures.employeeModel,
      fixtures.providerModel,
      internalApiClient,
      fixtures.connectorSessionModel,
      fixtures.agentSessionModel,
      fixtures.llmLogModel,
    );
    return { service, ...fixtures, internalApiClient };
  }

  it('认领排他：同一员工重复认领幂等', async () => {
    const { service } = buildService();
    const first = await service.claim('bot-1', 'emp-a');
    const second = await service.claim('bot-1', 'emp-a');
    expect(first.agentBotId).toBe('bot-1');
    expect(second.employeeId).toBe('emp-a');
  });

  it('认领排他：不同员工认领已占 bot 抛冲突', async () => {
    const { service } = buildService();
    await service.claim('bot-1', 'emp-a');
    await expect(service.claim('bot-1', 'emp-b')).rejects.toBeInstanceOf(ConflictException);
  });

  it('并发认领竞争：唯一索引兜底后按排他仲裁', async () => {
    const { service, model, store } = buildService();
    // 模拟并发：第一次 findOne 空，但 create 前另一请求已写入 emp-b
    model.create = async (input: Rec) => {
      store.set(input.agentBotId, { ...input, employeeId: 'emp-b' });
      throw Object.assign(new Error('dup'), { code: 11000 });
    };
    await expect(service.claim('bot-1', 'emp-a')).rejects.toBeInstanceOf(ConflictException);
  });

  it('释放：仅认领员工可释放，他人释放抛 403', async () => {
    const { service } = buildService();
    await service.claim('bot-1', 'emp-a');
    await expect(service.release('bot-1', 'emp-b')).rejects.toBeInstanceOf(ForbiddenException);
    await service.release('bot-1', 'emp-a');
    expect(await service.findByBot('bot-1')).toBeNull();
  });

  it('交接：from 员工把认领交给 to 员工，from 不符抛冲突', async () => {
    const { service } = buildService();
    await service.claim('bot-1', 'emp-a');
    await expect(service.handoff('bot-1', 'emp-x', 'emp-b')).rejects.toBeInstanceOf(ConflictException);
    const handed = await service.handoff('bot-1', 'emp-a', 'emp-b');
    expect(handed.employeeId).toBe('emp-b');
  });

  it('resolveEmployeeByBot / assertClaimedBy：任务路由与认领校验', async () => {
    const { service } = buildService();
    await service.claim('bot-1', 'emp-a');
    expect(await service.resolveEmployeeByBot('bot-1')).toBe('emp-a');
    await expect(service.assertClaimedBy('bot-1', 'emp-a')).resolves.toBeUndefined();
    await expect(service.assertClaimedBy('bot-1', 'emp-b')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.assertClaimedBy('bot-missing', 'emp-a')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('assertOwnedBy：认领 bot / 专属助理 / aiProxy 均可上报，其余 403（REQ-0226）', async () => {
    const { service, employees } = buildService();
    await service.claim('bot-1', 'emp-a');
    employees.set('emp-a', {
      id: 'emp-a',
      exclusiveAssistantAgentId: 'assistant-1',
      aiProxyAgentId: 'proxy-1',
    });
    await expect(service.assertOwnedBy('bot-1', 'emp-a')).resolves.toBeUndefined();
    await expect(service.assertOwnedBy('assistant-1', 'emp-a')).resolves.toBeUndefined();
    await expect(service.assertOwnedBy('proxy-1', 'emp-a')).resolves.toBeUndefined();
    await expect(service.assertOwnedBy('bot-2', 'emp-a')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('resolveAgentIdByIdentifier：按 id 或工号 no 解析到规范公开 id', async () => {
    const { service, agents } = buildService();
    agents.set('bot-1', { id: 'bot-1', no: 'B0005', name: '产品技术Leader', roleId: 'role-1' });
    expect(await service.resolveAgentIdByIdentifier('bot-1')).toBe('bot-1');
    expect(await service.resolveAgentIdByIdentifier('B0005')).toBe('bot-1');
    expect(await service.resolveAgentIdByIdentifier('missing')).toBeNull();
    expect(await service.resolveAgentIdByIdentifier('')).toBeNull();
  });

  it('listByEmployee：返回员工认领的 bot 列表，并附带名称与角色', async () => {
    const { service, agents, roles } = buildService();
    agents.set('bot-1', { id: 'bot-1', name: '前端开发助手', roleId: 'role-frontend' });
    agents.set('bot-2', { id: 'bot-2', name: '数据分析助手', roleId: 'role-data' });
    roles.set('role-frontend', { id: 'role-frontend', name: '前端开发' });
    roles.set('role-data', { id: 'role-data', name: '数据分析' });

    await service.claim('bot-1', 'emp-a');
    await service.claim('bot-2', 'emp-a');
    await service.claim('bot-3', 'emp-b');
    const claims = await service.listByEmployee('emp-a');
    expect(claims.map((c) => c.agentBotId).sort()).toEqual(['bot-1', 'bot-2']);
    expect(claims.find((c) => c.agentBotId === 'bot-1')).toMatchObject({ name: '前端开发助手', role: '前端开发' });
    expect(claims.find((c) => c.agentBotId === 'bot-2')).toMatchObject({ name: '数据分析助手', role: '数据分析' });
  });

  it('listByEmployee：附带模型与所属项目', async () => {
    const { service, agents } = buildService();
    agents.set('bot-1', {
      id: 'bot-1',
      name: '前端开发助手',
      roleId: 'role-frontend',
      model: { provider: 'deepseek', model: 'deepseek-chat', name: 'DeepSeek-V3' },
      projectId: 'proj-a',
    });

    await service.claim('bot-1', 'emp-a');
    const claims = await service.listByEmployee('emp-a');
    expect(claims[0]).toMatchObject({
      agentBotId: 'bot-1',
      model: { provider: 'deepseek', model: 'deepseek-chat', name: 'DeepSeek-V3' },
      projectId: 'proj-a',
    });
  });

  it('listByEmployee：附带 bot 默认推理等级', async () => {
    const { service, agents } = buildService();
    agents.set('bot-1', {
      id: 'bot-1',
      name: '前端开发助手',
      roleId: 'role-frontend',
      model: {
        provider: 'deepseek',
        model: 'deepseek-chat',
        name: 'DeepSeek-V3',
        reasoning: { enabled: true, effort: 'high', verbosity: 'medium' },
      },
    });

    await service.claim('bot-1', 'emp-a');
    const claims = await service.listByEmployee('emp-a');
    expect(claims[0].model?.reasoning).toEqual({ enabled: true, effort: 'high', verbosity: 'medium' });
  });

  it('listByEmployee：模型绑定渠道时附带支持的 wire 协议（endpoints keys）', async () => {
    const { service, agents, providers } = buildService();
    providers.set('507f1f77bcf86cd799439011', {
      _id: '507f1f77bcf86cd799439011',
      name: 'DeepSeek',
      presetKey: 'deepseek',
      type: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com',
      endpoints: {
        'chat-completions': { baseUrl: 'https://api.deepseek.com' },
        'openai-responses': { baseUrl: 'https://api.deepseek.com' },
        'anthropic-messages': { baseUrl: 'https://api.deepseek.com/anthropic' },
      },
    });
    agents.set('bot-1', {
      id: 'bot-1',
      name: 'coder-van',
      roleId: 'role-a',
      model: { provider: 'deepseek', model: 'deepseek-chat', name: 'DeepSeek-V3', providerId: '507f1f77bcf86cd799439011' },
    });

    await service.claim('bot-1', 'emp-a');
    const claims = await service.listByEmployee('emp-a');
    expect(claims[0].model?.supportedProtocols).toEqual([
      'chat-completions',
      'openai-responses',
      'anthropic-messages',
    ]);
  });

  it('listByEmployee：按渠道独立 id（UUID）解析支持的 wire 协议', async () => {
    const { service, agents, providers } = buildService();
    providers.set('db-row-1', {
      _id: '6b20dfa33287a280943b1aa0',
      id: '201225b0-74bf-41e4-9fd6-1087ea852785',
      name: 'DeepSeek官方',
      type: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com',
      endpoints: {
        'chat-completions': { baseUrl: 'https://api.deepseek.com' },
        'openai-responses': { baseUrl: 'https://api.deepseek.com' },
        'anthropic-messages': { baseUrl: 'https://api.deepseek.com/anthropic' },
      },
    });
    agents.set('bot-1', {
      id: 'bot-1',
      name: '产品技术Leader',
      roleId: 'role-a',
      model: {
        provider: 'deepseek',
        model: 'deepseek-flash',
        name: 'DeepSeek V4.1 Flash 1214',
        providerId: '201225b0-74bf-41e4-9fd6-1087ea852785',
      },
    });

    await service.claim('bot-1', 'emp-a');
    const claims = await service.listByEmployee('emp-a');
    expect(claims[0].model?.supportedProtocols).toEqual([
      'chat-completions',
      'openai-responses',
      'anthropic-messages',
    ]);
  });

  it('listByEmployee：渠道无 endpoints 时按 type 派生默认协议', async () => {
    const { service, agents, providers } = buildService();
    providers.set('p-anthropic', {
      _id: 'p-anthropic',
      name: 'Anthropic',
      presetKey: 'anthropic',
      type: 'anthropic',
      baseUrl: 'https://api.anthropic.com',
    });
    agents.set('bot-1', {
      id: 'bot-1',
      name: '助手',
      roleId: 'role-a',
      model: { provider: 'anthropic', model: 'claude', name: 'Claude' },
    });

    await service.claim('bot-1', 'emp-a');
    const claims = await service.listByEmployee('emp-a');
    expect(claims[0].model?.supportedProtocols).toEqual(['anthropic-messages']);
  });

  it('listAll：返回全部认领关系（UI 占用状态）', async () => {
    const { service } = buildService();
    await service.claim('bot-1', 'emp-a');
    await service.claim('bot-2', 'emp-b');
    const claims = await service.listAll();
    expect(claims.map((c) => c.agentBotId).sort()).toEqual(['bot-1', 'bot-2']);
  });

  it('listAssistants：返回员工专属助理的名称与角色', async () => {
    const { service, agents, roles, employees } = buildService();
    employees.set('emp-a', { id: 'emp-a', exclusiveAssistantAgentId: 'assistant-1' });
    agents.set('assistant-1', { id: 'assistant-1', name: 'Van的专属助理', roleId: 'role-assistant' });
    roles.set('role-assistant', { id: 'role-assistant', name: '专属助理' });

    const assistants = await service.listAssistants('emp-a');
    expect(assistants).toEqual([{ agentBotId: 'assistant-1', name: 'Van的专属助理', role: '专属助理' }]);
  });

  it('listAssistants：附带模型与所属项目', async () => {
    const { service, agents, employees } = buildService();
    employees.set('emp-a', { id: 'emp-a', exclusiveAssistantAgentId: 'assistant-1' });
    agents.set('assistant-1', {
      id: 'assistant-1',
      name: 'Van的专属助理',
      roleId: 'role-assistant',
      model: { provider: 'deepseek', model: 'deepseek-chat', name: 'DeepSeek-V3' },
      projectId: 'proj-b',
    });

    const assistants = await service.listAssistants('emp-a');
    expect(assistants[0]).toMatchObject({
      agentBotId: 'assistant-1',
      model: { provider: 'deepseek', model: 'deepseek-chat', name: 'DeepSeek-V3' },
      projectId: 'proj-b',
    });
  });

  it('listAssistants：模型绑定渠道时附带支持协议', async () => {
    const { service, agents, employees, providers } = buildService();
    providers.set('507f1f77bcf86cd799439012', {
      _id: '507f1f77bcf86cd799439012',
      name: 'DeepSeek',
      presetKey: 'deepseek',
      type: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com',
      endpoints: { 'chat-completions': { baseUrl: 'https://api.deepseek.com' } },
    });
    employees.set('emp-a', { id: 'emp-a', exclusiveAssistantAgentId: 'assistant-1' });
    agents.set('assistant-1', {
      id: 'assistant-1',
      name: 'Van的专属助理',
      roleId: 'role-assistant',
      model: { provider: 'deepseek', model: 'deepseek-chat', name: 'DeepSeek-V3', providerId: '507f1f77bcf86cd799439012' },
    });

    const assistants = await service.listAssistants('emp-a');
    expect(assistants[0].model?.supportedProtocols).toEqual(['chat-completions']);
  });

  it('listAssistants：无专属助理绑定时返回空列表', async () => {
    const { service } = buildService();
    expect(await service.listAssistants('emp-a')).toEqual([]);
  });

  it('listVisibleBots：返回专属助理与认领 bot（含 source 区分）', async () => {
    const { service, agents, roles, employees } = buildService();
    employees.set('emp-a', { id: 'emp-a', exclusiveAssistantAgentId: 'assistant-1' });
    agents.set('assistant-1', { id: 'assistant-1', name: 'Van的专属助理', roleId: 'role-assistant' });
    roles.set('role-assistant', { id: 'role-assistant', name: '专属助理' });
    agents.set('bot-1', { id: 'bot-1', name: '前端开发助手', roleId: 'role-frontend' });
    roles.set('role-frontend', { id: 'role-frontend', name: '前端开发' });

    await service.claim('bot-1', 'emp-a');

    expect(await service.listVisibleBots('emp-a')).toEqual([
      { agentBotId: 'assistant-1', name: 'Van的专属助理', role: '专属助理', source: 'assistant' },
      { agentBotId: 'bot-1', name: '前端开发助手', role: '前端开发', source: 'claimed' },
    ]);
  });

  it('listEmployeeBotIds：返回认领 bot 与专属助理/AI 代理的并集（去重）', async () => {
    const { service, employees } = buildService();
    await service.claim('bot-1', 'emp-a');
    await service.claim('bot-2', 'emp-a');
    employees.set('emp-a', { id: 'emp-a', exclusiveAssistantAgentId: 'assistant-1', aiProxyAgentId: 'bot-2' });
    expect((await service.listEmployeeBotIds('emp-a')).sort()).toEqual(['assistant-1', 'bot-1', 'bot-2']);
  });

  it('listEmployeeBotIds：无认领且无专属助理/AI 代理时返回空列表', async () => {
    const { service } = buildService();
    expect(await service.listEmployeeBotIds('emp-a')).toEqual([]);
  });

  it('getOnboarding：转发根后端 onboarding 状态', async () => {
    const { service, internalApiClient } = buildService();
    internalApiClient.getEmployeeOnboarding = async () => ({ status: 'in-progress' });
    expect(await service.getOnboarding('emp-a')).toEqual({ status: 'in-progress' });
  });

  it('getOnboarding：无记录返回 null', async () => {
    const { service } = buildService();
    expect(await service.getOnboarding('emp-a')).toBeNull();
  });

  it('认领门槛：claimable=false 的 bot 拒绝认领（REQ-0279）', async () => {
    const { service, agents } = buildService();
    agents.set('bot-1', {
      id: 'bot-1',
      name: '不可认领 Bot',
      roleId: 'role-1',
      claimable: false,
    });
    await expect(service.claim('bot-1', 'emp-a')).rejects.toThrow('Bot is not claimable');
  });

  it('creator 绑定：非管理员创建自动绑定后不可释放（REQ-0279）', async () => {
    const { service } = buildService();
    const created = await service.claim('bot-1', 'emp-a', { boundBy: 'creator' });
    expect(created).toMatchObject({
      boundBy: 'creator',
      canUnbind: false,
      unbindBlockers: ['creator-bound'],
    });
    await expect(service.release('bot-1', 'emp-a')).rejects.toThrow('creator-bound');
  });

  it('会话历史：存在 connector_sessions / agent_sessions / llm_logs 时不可释放（REQ-0279）', async () => {
    const fixtures = buildService();
    await fixtures.service.claim('bot-1', 'emp-a');

    fixtures.connectorSessionModel.exists = async () => ({ _id: 'cs-1' });
    await expect(fixtures.service.release('bot-1', 'emp-a')).rejects.toThrow('has-session-history');

    fixtures.connectorSessionModel.exists = async () => null;
    fixtures.agentSessionModel.exists = async () => ({ _id: 'as-1' });
    await expect(fixtures.service.release('bot-1', 'emp-a')).rejects.toThrow('has-session-history');

    fixtures.agentSessionModel.exists = async () => null;
    fixtures.llmLogModel.exists = async () => ({ _id: 'log-1' });
    await expect(fixtures.service.release('bot-1', 'emp-a')).rejects.toThrow('has-session-history');
  });

  it('会话历史：hasSessionHistory 覆盖 bot id 与 _id，且查询三类集合', async () => {
    const { service, agents, connectorSessionModel, agentSessionModel, llmLogModel } = buildService();
    agents.set('bot-1', { id: 'bot-1', name: 'Bot', roleId: 'role-1' });
    const calls: Array<{ collection: string; filter: any }> = [];
    connectorSessionModel.exists = async (filter: any) => {
      calls.push({ collection: 'connector', filter });
      return null;
    };
    agentSessionModel.exists = async (filter: any) => {
      calls.push({ collection: 'agent', filter });
      return null;
    };
    llmLogModel.exists = async (filter: any) => {
      calls.push({ collection: 'llm', filter });
      return { _id: 'log-1' };
    };

    expect(await service.hasSessionHistory('bot-1')).toBe(true);
    expect(calls.find((c) => c.collection === 'connector')?.filter).toEqual({
      agentId: { $in: ['bot-1'] },
    });
    expect(calls.find((c) => c.collection === 'agent')?.filter).toEqual({
      ownerType: 'agent',
      ownerId: { $in: ['bot-1'] },
    });
    expect(calls.find((c) => c.collection === 'llm')?.filter).toEqual({
      $or: [{ agentBotId: { $in: ['bot-1'] } }, { agentId: { $in: ['bot-1'] } }],
    });
  });

  it('交接：creator 绑定可交接给其他成员，交接后归属新成员并可释放（REQ-0279）', async () => {
    const { service } = buildService();
    await service.claim('bot-1', 'emp-a', { boundBy: 'creator' });

    const handed = await service.handoff('bot-1', 'emp-a', 'emp-b');
    expect(handed).toMatchObject({
      agentBotId: 'bot-1',
      employeeId: 'emp-b',
      boundBy: 'claim',
      canUnbind: true,
      unbindBlockers: [],
    });
    await service.release('bot-1', 'emp-b');
    expect(await service.findByBot('bot-1')).toBeNull();
  });

  it('listAll / listByEmployee：回填 boundBy、canUnbind、unbindBlockers（REQ-0279）', async () => {
    const { service, connectorSessionModel } = buildService();
    await service.claim('bot-1', 'emp-a', { boundBy: 'creator' });
    await service.claim('bot-2', 'emp-a');
    connectorSessionModel.exists = async (filter: any) =>
      filter.agentId?.$in?.includes('bot-2') ? { _id: 'cs-1' } : null;

    const all = await service.listAll();
    expect(all.find((c) => c.agentBotId === 'bot-1')).toMatchObject({
      boundBy: 'creator',
      canUnbind: false,
      unbindBlockers: ['creator-bound'],
    });
    expect(all.find((c) => c.agentBotId === 'bot-2')).toMatchObject({
      boundBy: 'claim',
      canUnbind: false,
      unbindBlockers: ['has-session-history'],
    });

    const byEmployee = await service.listByEmployee('emp-a');
    expect(byEmployee.find((c) => c.agentBotId === 'bot-1')?.canUnbind).toBe(false);
    expect(byEmployee.find((c) => c.agentBotId === 'bot-2')?.unbindBlockers).toEqual([
      'has-session-history',
    ]);
  });
});
