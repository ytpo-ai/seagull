import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { LlmProxyService } from './llm-proxy.service';

describe('LlmProxyService（全协议直通）', () => {
  const agent = {
    name: '架构师',
    roleId: 'role-architect',
    isActive: true,
    id: 'agent-1',
    _id: 'agent-1',
    model: { id: 'model-1', provider: 'deepseek', model: 'deepseek-v4', providerId: 'prov-1' },
    config: {},
    skills: [],
  };
  const provider = { _id: 'prov-1', name: 'deepseek', status: 'active', apiKeyCiphertext: 'enc' };
  const modelDoc = { id: 'model-1', provider: 'deepseek', model: 'deepseek-v4', status: 'active' };

  const passthroughOk = async () => ({
    ok: true,
    status: 200,
    headers: { 'content-type': 'application/json' },
    body: null,
    text: async () => '{"ok":true}',
  });

  function buildService(overrides: Record<string, any> = {}) {
    const deps = {
      agentApiKeyService: {
        resolveAgentByKey: async () => ({ agentId: 'agent-1', keyId: 'key-1' }),
      },
      seatClaimService: {
        listEmployeeBotIds: async () => ['agent-1'],
        resolveAgentIdByIdentifier: async (id: string) => id,
      },
      memoryRouter: { recall: async () => ({ hits: [], degraded: true }) },
      proxyService: {
        passthrough: passthroughOk,
      },
      modelPricingService: { getPricing: async () => undefined, calculateCost: () => 0 },
      agentModel: { findOne: () => ({ exec: async () => agent }) },
      agentRoleModel: { findOne: () => ({ lean: () => ({ exec: async () => ({ code: 'technical-architect' }) }) }) },
      providerModel: { findById: () => ({ exec: async () => provider }), findOne: () => ({ exec: async () => provider }) },
      modelRegistryModel: { findOne: () => ({ exec: async () => modelDoc }) },
      agentMessageModel: { create: async (doc: any) => doc, aggregate: async () => [] },
      agentPartModel: { create: async (doc: any) => doc },
      agentSessionModel: {
        findOneAndUpdate: () => ({ exec: async () => ({ id: 'session-1' }) }),
        updateOne: () => ({ exec: async () => undefined }),
      },
      skillModel: { find: () => ({ select: () => ({ lean: () => ({ exec: async () => [] }) }) }) },
      messageBus: { publish: async () => undefined },
      llmLogService: { record: async () => undefined },
      ...overrides,
    };
    return new LlmProxyService(
      deps.agentApiKeyService as any,
      deps.seatClaimService as any,
      deps.memoryRouter as any,
      deps.proxyService as any,
      deps.modelPricingService as any,
      deps.agentModel as any,
      deps.agentRoleModel as any,
      deps.providerModel as any,
      deps.modelRegistryModel as any,
      deps.agentMessageModel as any,
      deps.agentPartModel as any,
      deps.agentSessionModel as any,
      deps.skillModel as any,
      deps.messageBus as any,
      deps.llmLogService as any,
    );
  }

  it('无效 key 抛 401', async () => {
    const service = buildService({ agentApiKeyService: { resolveAgentByKey: async () => null } });
    await expect(service.complete('sk-agent-bad', { messages: [{ role: 'user', content: 'hi' }] })).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('bot 中转：员工不拥有该 bot 时抛 403', async () => {
    const service = buildService({
      seatClaimService: { listEmployeeBotIds: async () => [], resolveAgentIdByIdentifier: async (id: string) => id },
    });
    await expect(
      service.completeForBot('employee-a', 'agent-1', { messages: [{ role: 'user', content: 'hi' }] }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('bot 中转：工号 no 解析到规范 id 后通过 ownership（REQ-0211/0214）', async () => {
    let resolved: string | undefined;
    const assistant = { ...agent, skills: ['skill-1'] };
    const service = buildService({
      seatClaimService: {
        listEmployeeBotIds: async () => ['agent-1'],
        resolveAgentIdByIdentifier: async (id: string) => {
          resolved = id;
          return id === 'B0005' ? 'agent-1' : id;
        },
      },
      agentModel: { findOne: () => ({ exec: async () => assistant }) },
      skillModel: {
        findOne: (q: any) => ({
          lean: () => ({
            exec: async () => (q.slug === 'rock-runner-detection'
              ? { id: 'skill-1', name: '检测编排', slug: 'rock-runner-detection', content: '检测正文' }
              : null),
          }),
        }),
      },
    });
    const skill = await service.getSkillForBot('employee-a', 'B0005', 'rock-runner-detection');
    expect(resolved).toBe('B0005');
    expect(skill.content).toBe('检测正文');
  });

  it('bot 中转：UUID 公开 id 不进入 _id 条件，避免 Cast to ObjectId（REQ-0299 回归）', async () => {
    const queries: any[] = [];
    const uuid = '8e34ebac-baf8-407c-a556-ab773429c53b';
    const service = buildService({
      seatClaimService: {
        listEmployeeBotIds: async () => [uuid],
        resolveAgentIdByIdentifier: async () => uuid,
      },
      agentModel: {
        findOne: (q: any) => { queries.push(q); return { exec: async () => agent }; },
      },
    });
    await service.completeForBot('employee-a', uuid, { messages: [{ role: 'user', content: 'hi' }] });
    expect(queries[0]).toEqual({ id: uuid });
  });

  it('bot 中转：ObjectId 形态 id 仍走 $or 双条件，保持旧数据兼容', async () => {
    const queries: any[] = [];
    const objectIdLike = '6b27c5525e456fe4e9ac4784';
    const service = buildService({
      seatClaimService: {
        listEmployeeBotIds: async () => [objectIdLike],
        resolveAgentIdByIdentifier: async () => objectIdLike,
      },
      agentModel: {
        findOne: (q: any) => { queries.push(q); return { exec: async () => agent }; },
      },
    });
    await service.completeForBot('employee-a', objectIdLike, { messages: [{ role: 'user', content: 'hi' }] });
    expect(queries[0]).toEqual({ $or: [{ _id: objectIdLike }, { id: objectIdLike }] });
  });

  it('chat 直通：按 chat-completions 协议转发，路由模型写回 body', async () => {
    let capturedProtocol: any;
    let capturedBody: any;
    const service = buildService({
      proxyService: {
        passthrough: async (_provider: any, protocol: any, body: any) => {
          capturedProtocol = protocol;
          capturedBody = body;
          return passthroughOk();
        },
      },
    });
    await service.complete('sk-agent-good', { messages: [{ role: 'user', content: 'hi' }] });

    expect(capturedProtocol).toBe('chat-completions');
    expect(capturedBody.model).toBe('deepseek-v4');
    expect(capturedBody.messages).toEqual([{ role: 'user', content: 'hi' }]);
  });

  it('chat 直通：reasoning_effort 转成上游 reasoning 字段并删除扩展字段', async () => {
    let capturedBody: any;
    const service = buildService({
      proxyService: {
        passthrough: async (_provider: any, _protocol: any, body: any) => {
          capturedBody = body;
          return passthroughOk();
        },
      },
    });
    await service.completeForBot('employee-a', 'agent-1', {
      messages: [{ role: 'user', content: 'hi' }],
      reasoning_effort: 'high',
    });

    expect(capturedBody.reasoning).toEqual({ enabled: true, effort: 'high', verbosity: 'medium' });
    expect(capturedBody.reasoning_effort).toBeUndefined();
  });

  it('chat 直通：reasoning_effort=off 归一为云端词汇 none', async () => {
    let capturedBody: any;
    const service = buildService({
      proxyService: {
        passthrough: async (_provider: any, _protocol: any, body: any) => {
          capturedBody = body;
          return passthroughOk();
        },
      },
    });
    await service.completeForBot('employee-a', 'agent-1', {
      messages: [{ role: 'user', content: 'hi' }],
      reasoning_effort: 'off',
    });

    expect(capturedBody.reasoning).toEqual({ enabled: true, effort: 'none', verbosity: 'medium' });
    expect(capturedBody.reasoning_effort).toBeUndefined();
  });

  it('responses 直通：原始 input 透传（input_text 不拍平）', async () => {
    let capturedProtocol: any;
    let capturedBody: any;
    const service = buildService({
      proxyService: {
        passthrough: async (_provider: any, protocol: any, body: any) => {
          capturedProtocol = protocol;
          capturedBody = body;
          return passthroughOk();
        },
      },
    });
    await service.completeForBotResponses('employee-a', 'agent-1', {
      instructions: 'you are a bot',
      input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] }],
      tools: [{ type: 'function', name: 'exec_command', parameters: {} }],
    });

    expect(capturedProtocol).toBe('openai-responses');
    expect(capturedBody.model).toBe('deepseek-v4');
    expect(capturedBody.instructions).toBe('you are a bot');
    // 关键：直通，input_text 原样保留，不翻译成 chat
    expect(capturedBody.input).toEqual([{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] }]);
    expect(capturedBody.tools).toEqual([{ type: 'function', name: 'exec_command', parameters: {} }]);
  });

  it('anthropic 直通：原始 system/messages 透传', async () => {
    let capturedProtocol: any;
    let capturedBody: any;
    const service = buildService({
      proxyService: {
        passthrough: async (_provider: any, protocol: any, body: any) => {
          capturedProtocol = protocol;
          capturedBody = body;
          return passthroughOk();
        },
      },
    });
    await service.completeForBotAnthropic('employee-a', 'agent-1', {
      system: 'system prompt',
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 64,
    });

    expect(capturedProtocol).toBe('anthropic-messages');
    expect(capturedBody.model).toBe('deepseek-v4');
    expect(capturedBody.system).toBe('system prompt');
    expect(capturedBody.messages).toEqual([{ role: 'user', content: 'hi' }]);
    expect(capturedBody.max_tokens).toBe(64);
  });

  it('模型路由：id 优先匹配，避免误命中第三方渠道 model 字段带 provider/ 前缀的模型', async () => {
    const queries: any[] = [];
    let routedModel: any;
    const service = buildService({
      agentModel: {
        findOne: () => ({
          exec: async () => ({
            ...agent,
            model: { id: 'deepseek/deepseek-flash', provider: 'deepseek', model: 'deepseek-flash', providerId: 'prov-1' },
          }),
        }),
      },
      modelRegistryModel: {
        findOne: (q: any) => {
          queries.push(q);
          if (q.id === 'deepseek/deepseek-flash') {
            return { exec: async () => ({ id: 'deepseek/deepseek-flash', provider: 'deepseek', model: 'deepseek-flash', status: 'active' }) };
          }
          return { exec: async () => ({ id: 'tencent-tokenhub/deepseek-deepseek-flash', provider: 'tencent-tokenhub', model: 'deepseek/deepseek-flash', status: 'active' }) };
        },
      },
      proxyService: {
        passthrough: async (_provider: any, _protocol: any, body: any) => {
          routedModel = body.model;
          return passthroughOk();
        },
      },
    });

    await service.completeForBot('employee-a', 'agent-1', { model: 'seagull-relay', messages: [{ role: 'user', content: 'hi' }] });

    expect(queries[0]).toEqual({ id: 'deepseek/deepseek-flash' });
    expect(routedModel).toBe('deepseek-flash');
  });

  it('直通：不再落 user/assistant 消息，usage 进 llm_log（rockSessionId 归并）', async () => {
    const created: any[] = [];
    const logs: any[] = [];
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { created.push(doc); return doc; }, aggregate: async () => [] },
      llmLogService: { record: async (doc: any) => { logs.push(doc); return undefined; } },
      proxyService: {
        passthrough: async () => ({
          ok: true,
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: null,
          text: async () => JSON.stringify({
            id: 'chatcmpl-1',
            choices: [{ index: 0, message: { role: 'assistant', content: '你好' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, prompt_tokens_details: { cached_tokens: 30 } },
          }),
        }),
      },
    });
    await service.complete('sk-agent-good', { messages: [{ role: 'user', content: 'hi' }] }, { rockSessionId: 'rock-1', relayed: true });

    expect(created).toHaveLength(0);
    expect(logs).toHaveLength(1);
    expect(logs[0].rockSessionId).toBe('rock-1');
    expect(logs[0].tokens).toEqual({ input: 70, output: 20, total: 120, cacheRead: 30 });
  });

  it('直通：会话 id 优先 x-rock-session-id，其次 x-session-id（toolSessionId）', async () => {
    const sessionCalls: any[] = [];
    const service = buildService({
      agentSessionModel: {
        findOneAndUpdate: (query: any) => { sessionCalls.push(query); return { exec: async () => ({ id: query.id }) }; },
        updateOne: () => ({ exec: async () => undefined }),
      },
    });

    // 无 x-rock-session-id 时，回退 toolSessionId（x-session-id）
    await service.complete('sk-agent-good', { messages: [{ role: 'user', content: 'hi' }] }, { toolSessionId: 'tool-1', relayed: true });
    expect(sessionCalls[0].id).toBe('tool-1');

    // 有 x-rock-session-id 时，优先用 rockSessionId
    await service.complete('sk-agent-good', { messages: [{ role: 'user', content: 'hi' }] }, { rockSessionId: 'rock-1', toolSessionId: 'tool-1', relayed: true });
    expect(sessionCalls[1].id).toBe('rock-1');
  });

  it('会话 title 取第一条 user 消息（跳过 runtime-context 快照）', async () => {
    const sessionUpdates: any[] = [];
    const service = buildService({
      agentSessionModel: {
        findOneAndUpdate: (_query: any, update: any) => { sessionUpdates.push(update); return { exec: async () => ({ id: 'session-1' }) }; },
        updateOne: () => ({ exec: async () => undefined }),
      },
    });
    await service.completeForBotAnthropic('employee-a', 'agent-1', {
      system: 'sys',
      messages: [
        { role: 'user', content: '执行器检测\n\n你是员工工作台的专属助理。' },
        { role: 'user', content: '<system-reminder>\nThe following information describes your current session...' },
      ],
      max_tokens: 64,
    });
    expect(sessionUpdates[0].$setOnInsert.title).toBe('执行器检测');
  });

  it('responses 直通：从原始响应回收 input_tokens/output_tokens 进 llm_log', async () => {
    const created: any[] = [];
    const logs: any[] = [];
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { created.push(doc); return doc; }, aggregate: async () => [] },
      llmLogService: { record: async (doc: any) => { logs.push(doc); return undefined; } },
      proxyService: {
        passthrough: async () => ({
          ok: true,
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: null,
          text: async () => JSON.stringify({
            id: 'resp_1',
            output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'hi' }] }],
            usage: { input_tokens: 50, output_tokens: 10, total_tokens: 60 },
          }),
        }),
      },
    });
    await service.completeForBotResponses('employee-a', 'agent-1', {
      input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] }],
    });

    expect(created).toHaveLength(0);
    expect(logs).toHaveLength(1);
    expect(logs[0].tokens).toEqual({ input: 50, output: 10, total: 60 });
  });

  it('anthropic 直通流式：output 取 message_delta，usage 进 llm_log（不再落消息）', async () => {
    const created: any[] = [];
    const logs: any[] = [];
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { created.push(doc); return doc; }, aggregate: async () => [] },
      llmLogService: { record: async (doc: any) => { logs.push(doc); return undefined; } },
      proxyService: {
        passthrough: async () => ({
          ok: true,
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
          body: null,
          text: async () => [
            'data: {"type":"message_start","message":{"usage":{"input_tokens":100,"output_tokens":0,"cache_read_input_tokens":30}}}',
            'data: {"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}',
            'data: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"let me think"}}',
            'data: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_1","name":"bash","input":{}}}',
            'data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"cmd\\":"}}',
            'data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"\\"ls\\"}"}}',
            'data: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":25}}',
            'data: {"type":"message_stop"}',
          ].join('\n'),
        }),
      },
    });
    await service.completeForBotAnthropic('employee-a', 'agent-1', {
      system: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 64,
    });

    expect(created).toHaveLength(0);
    expect(logs).toHaveLength(1);
    expect(logs[0].tokens).toMatchObject({ input: 100, output: 25 });
  });

  it('anthropic 直通流式：text_delta 正文不再落 content，usage 进 llm_log', async () => {
    const created: any[] = [];
    const logs: any[] = [];
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { created.push(doc); return doc; }, aggregate: async () => [] },
      llmLogService: { record: async (doc: any) => { logs.push(doc); return undefined; } },
      proxyService: {
        passthrough: async () => ({
          ok: true,
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
          body: null,
          text: async () => [
            'data: {"type":"message_start","message":{"usage":{"input_tokens":50,"output_tokens":0}}}',
            'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
            'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"hello"}}',
            'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":7}}',
            'data: {"type":"message_stop"}',
          ].join('\n'),
        }),
      },
    });
    await service.completeForBotAnthropic('employee-a', 'agent-1', {
      system: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 64,
    });

    expect(created).toHaveLength(0);
    expect(logs).toHaveLength(1);
    expect(logs[0].tokens).toMatchObject({ input: 50, output: 7 });
  });

  it('relay 路径（relaySource=llm-relay）：重建 user + assistant 消息 + tool_call parts', async () => {
    const messages: any[] = [];
    const parts: any[] = [];
    const sessionState: { metadata: Record<string, any> } = { metadata: {} };
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { messages.push(doc); return doc; }, aggregate: async () => [] },
      agentPartModel: { create: async (doc: any) => { parts.push(doc); return doc; } },
      agentSessionModel: {
        findOne: () => ({ lean: () => ({ exec: async () => sessionState }) }),
        findOneAndUpdate: (_q: any, update: any) => {
          if (update?.$inc?.['metadata.relayTurn']) sessionState.metadata.relayTurn = (sessionState.metadata.relayTurn ?? 0) + update.$inc['metadata.relayTurn'];
          if (update?.$set?.['metadata.relayLastUser'] !== undefined) sessionState.metadata.relayLastUser = update.$set['metadata.relayLastUser'];
          return {
            lean: () => ({ exec: async () => ({ metadata: sessionState.metadata }) }),
            exec: async () => ({ metadata: sessionState.metadata }),
          };
        },
        updateOne: () => ({ exec: async () => undefined }),
      },
      proxyService: {
        passthrough: async () => ({
          ok: true,
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: null,
          text: async () => JSON.stringify({
            id: 'chatcmpl-1',
            choices: [{ index: 0, message: { role: 'assistant', content: '我来执行', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'bash', arguments: '{"cmd":"ls"}' } }] }, finish_reason: 'tool_calls' }],
            usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
          }),
        }),
      },
    });
    await service.completeForBot(
      'employee-a',
      'agent-1',
      { messages: [{ role: 'user', content: '列出文件' }] },
      { relaySource: 'llm-relay', rockSessionId: 'relay-1', relayed: true, agentBotId: 'agent-1' },
    );

    const userMsg = messages.find((m) => m.role === 'user');
    const assistantMsg = messages.find((m) => m.role === 'assistant');
    expect(userMsg).toBeTruthy();
    expect(userMsg.content).toBe('列出文件');
    expect(userMsg.turn).toBe(1);
    expect(assistantMsg).toBeTruthy();
    expect(assistantMsg.content).toBe('我来执行');
    expect(assistantMsg.finish).toBe('tool-calls');
    expect(assistantMsg.turn).toBe(1);
    expect(parts).toHaveLength(1);
    expect(parts[0].type).toBe('tool_call');
    expect(parts[0].toolId).toBe('bash');
    expect(parts[0].input).toEqual({ cmd: 'ls' });
  });

  it('relay 路径：turn 递增 + user 内容水位去重（历史重放/压缩后不重复）', async () => {
    const messages: any[] = [];
    const sessionState: { metadata: Record<string, any> } = { metadata: {} };
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { messages.push(doc); return doc; }, aggregate: async () => [] },
      agentPartModel: { create: async (doc: any) => doc },
      agentSessionModel: {
        findOne: () => ({ lean: () => ({ exec: async () => sessionState }) }),
        findOneAndUpdate: (_q: any, update: any) => {
          if (update?.$inc?.['metadata.relayTurn']) sessionState.metadata.relayTurn = (sessionState.metadata.relayTurn ?? 0) + update.$inc['metadata.relayTurn'];
          if (update?.$set?.['metadata.relayLastUser'] !== undefined) sessionState.metadata.relayLastUser = update.$set['metadata.relayLastUser'];
          return {
            lean: () => ({ exec: async () => ({ metadata: sessionState.metadata }) }),
            exec: async () => ({ metadata: sessionState.metadata }),
          };
        },
        updateOne: () => ({ exec: async () => undefined }),
      },
      proxyService: {
        passthrough: async () => ({
          ok: true,
          status: 200,
          headers: {},
          body: null,
          text: async () => JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }),
        }),
      },
    });

    const provenance = { relaySource: 'llm-relay', rockSessionId: 'relay-1', relayed: true, agentBotId: 'agent-1' } as any;
    // 第 1 轮：user A
    await service.completeForBot('employee-a', 'agent-1', { messages: [{ role: 'user', content: 'A' }] }, provenance);
    // 工具续跑：末位 user 仍是 A → 不重复写 user
    await service.completeForBot('employee-a', 'agent-1', { messages: [{ role: 'user', content: 'A' }, { role: 'assistant', content: 'ok' }, { role: 'tool', content: 'result' }] }, provenance);
    // 新轮：user B
    await service.completeForBot('employee-a', 'agent-1', { messages: [{ role: 'user', content: 'A' }, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'B' }] }, provenance);

    const userMsgs = messages.filter((m) => m.role === 'user');
    expect(userMsgs).toHaveLength(2);
    expect(userMsgs[0].content).toBe('A');
    expect(userMsgs[0].turn).toBe(1);
    expect(userMsgs[1].content).toBe('B');
    expect(userMsgs[1].turn).toBe(2);
  });

  it('anthropic relay：末位扫描跳过 runtime-context 快照，识别真实 user 输入', async () => {
    const messages: any[] = [];
    const sessionState: { metadata: Record<string, any> } = { metadata: {} };
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { messages.push(doc); return doc; }, aggregate: async () => [] },
      agentPartModel: { create: async (doc: any) => doc, findOne: () => ({ lean: () => ({ exec: async () => null }) }) },
      agentSessionModel: {
        findOne: () => ({ lean: () => ({ exec: async () => sessionState }) }),
        findOneAndUpdate: (_q: any, update: any) => {
          if (update?.$inc?.['metadata.relayTurn']) sessionState.metadata.relayTurn = (sessionState.metadata.relayTurn ?? 0) + update.$inc['metadata.relayTurn'];
          if (update?.$set?.['metadata.relayLastUser'] !== undefined) sessionState.metadata.relayLastUser = update.$set['metadata.relayLastUser'];
          return { lean: () => ({ exec: async () => ({ metadata: sessionState.metadata }) }), exec: async () => ({ metadata: sessionState.metadata }) };
        },
        updateOne: () => ({ exec: async () => undefined }),
      },
      proxyService: {
        passthrough: async () => ({
          ok: true,
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: null,
          text: async () => JSON.stringify({ type: 'message', role: 'assistant', content: [{ type: 'text', text: '你好！' }] }),
        }),
      },
    });

    await service.completeForBotAnthropic(
      'employee-a',
      'agent-1',
      {
        messages: [
          { role: 'user', content: '/bot-b0005 你好吗' },
          { role: 'user', content: [{ type: 'text', text: '<system-reminder>\n会话信息快照...</system-reminder>' }] },
          { role: 'user', content: [{ type: 'text', text: '<skill_content name="bot-b0005">身份与工作入口...</skill_content>' }] },
          { role: 'user', content: [{ type: 'text', text: 'Time sampled while preparing turn 1, step 1: 2026-12-13T07:57:25+08:00' }] },
        ],
        max_tokens: 64,
      },
      { relaySource: 'llm-relay', rockSessionId: 'relay-anthropic-1', relayed: true, agentBotId: 'agent-1' },
    );

    const userMsg = messages.find((m) => m.role === 'user');
    expect(userMsg).toBeTruthy();
    expect(userMsg.content).toBe('/bot-b0005 你好吗');
    expect(userMsg.turn).toBe(1);
  });

  it('anthropic relay：synthetic 合成块不当作 user 轮、不自增 turn', async () => {
    const messages: any[] = [];
    const sessionState: { metadata: Record<string, any> } = { metadata: {} };
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { messages.push(doc); return doc; }, aggregate: async () => [] },
      agentPartModel: { create: async (doc: any) => doc, findOne: () => ({ lean: () => ({ exec: async () => null }) }) },
      agentSessionModel: {
        findOne: () => ({ lean: () => ({ exec: async () => sessionState }) }),
        findOneAndUpdate: (_q: any, update: any) => {
          if (update?.$inc?.['metadata.relayTurn']) sessionState.metadata.relayTurn = (sessionState.metadata.relayTurn ?? 0) + update.$inc['metadata.relayTurn'];
          if (update?.$set?.['metadata.relayLastUser'] !== undefined) sessionState.metadata.relayLastUser = update.$set['metadata.relayLastUser'];
          return { lean: () => ({ exec: async () => ({ metadata: sessionState.metadata }) }), exec: async () => ({ metadata: sessionState.metadata }) };
        },
        updateOne: () => ({ exec: async () => undefined }),
      },
      proxyService: {
        passthrough: async () => ({
          ok: true,
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: null,
          text: async () => JSON.stringify({ type: 'message', role: 'assistant', content: [{ type: 'text', text: '好的' }] }),
        }),
      },
    });

    const provenance = { relaySource: 'llm-relay', rockSessionId: 'relay-synthetic', relayed: true, agentBotId: 'agent-1' } as any;
    // 第 1 轮：真实 user → turn 1
    await service.completeForBotAnthropic('employee-a', 'agent-1', {
      messages: [{ role: 'user', content: '帮我查天气' }],
      max_tokens: 64,
    }, provenance);
    // 工具续跑：末位 user 只有 synthetic 合成块 → 不当作新 user、不自增 turn
    await service.completeForBotAnthropic('employee-a', 'agent-1', {
      messages: [
        { role: 'user', content: '帮我查天气' },
        { role: 'assistant', content: [{ type: 'tool_use', id: 'call_1', name: 'web_search', input: { queries: ['天气'] } }] },
        { role: 'user', content: [{ type: 'text', text: 'The following tool was executed by the user', synthetic: true }] },
      ],
      max_tokens: 64,
    }, provenance);

    const userMsgs = messages.filter((m) => m.role === 'user');
    expect(userMsgs).toHaveLength(1);
    expect(userMsgs[0].content).toBe('帮我查天气');
    expect(sessionState.metadata.relayTurn).toBe(1);
  });

  it('anthropic relay：Instructions from 前缀的 AGENTS.md 注入不当作 user 轮', async () => {
    const messages: any[] = [];
    const sessionState: { metadata: Record<string, any> } = { metadata: {} };
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { messages.push(doc); return doc; }, aggregate: async () => [] },
      agentPartModel: { create: async (doc: any) => doc, findOne: () => ({ lean: () => ({ exec: async () => null }) }) },
      agentSessionModel: {
        findOne: () => ({ lean: () => ({ exec: async () => sessionState }) }),
        findOneAndUpdate: (_q: any, update: any) => {
          if (update?.$inc?.['metadata.relayTurn']) sessionState.metadata.relayTurn = (sessionState.metadata.relayTurn ?? 0) + update.$inc['metadata.relayTurn'];
          if (update?.$set?.['metadata.relayLastUser'] !== undefined) sessionState.metadata.relayLastUser = update.$set['metadata.relayLastUser'];
          return { lean: () => ({ exec: async () => ({ metadata: sessionState.metadata }) }), exec: async () => ({ metadata: sessionState.metadata }) };
        },
        updateOne: () => ({ exec: async () => undefined }),
      },
      proxyService: {
        passthrough: async () => ({
          ok: true,
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: null,
          text: async () => JSON.stringify({ type: 'message', role: 'assistant', content: [{ type: 'text', text: '收到' }] }),
        }),
      },
    });

    const provenance = { relaySource: 'llm-relay', rockSessionId: 'relay-instructions', relayed: true, agentBotId: 'agent-1' } as any;
    await service.completeForBotAnthropic('employee-a', 'agent-1', {
      messages: [{ role: 'user', content: '开始执行任务' }],
      max_tokens: 64,
    }, provenance);
    // 末位 user 是 read 工具带出的 AGENTS.md 指令内容（Instructions from 前缀）→ 不当作新 user
    await service.completeForBotAnthropic('employee-a', 'agent-1', {
      messages: [
        { role: 'user', content: '开始执行任务' },
        { role: 'assistant', content: [{ type: 'tool_use', id: 'call_1', name: 'read', input: { path: 'AGENTS.md' } }] },
        { role: 'user', content: [{ type: 'text', text: 'Instructions from: /repo/AGENTS.md\n# AGENTS.md\n规则正文...' }] },
      ],
      max_tokens: 64,
    }, provenance);

    const userMsgs = messages.filter((m) => m.role === 'user');
    expect(userMsgs).toHaveLength(1);
    expect(userMsgs[0].content).toBe('开始执行任务');
    expect(sessionState.metadata.relayTurn).toBe(1);
  });

  it('anthropic relay：tool_result 落 part、不当作 user 轮、不自增 turn', async () => {
    const messages: any[] = [];
    const partStore: any[] = [];
    const sessionState: { metadata: Record<string, any> } = { metadata: {} };
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { messages.push(doc); return doc; }, aggregate: async () => [] },
      agentPartModel: {
        create: async (doc: any) => { partStore.push(doc); return doc; },
        findOne: (q: any) => ({
          lean: () => ({
            exec: async () => partStore.find((p) => p.runId === q.runId && p.toolCallId === q.toolCallId && p.type === q.type) || null,
          }),
        }),
      },
      agentSessionModel: {
        findOne: () => ({ lean: () => ({ exec: async () => sessionState }) }),
        findOneAndUpdate: (_q: any, update: any) => {
          if (update?.$inc?.['metadata.relayTurn']) sessionState.metadata.relayTurn = (sessionState.metadata.relayTurn ?? 0) + update.$inc['metadata.relayTurn'];
          if (update?.$set?.['metadata.relayLastUser'] !== undefined) sessionState.metadata.relayLastUser = update.$set['metadata.relayLastUser'];
          return { lean: () => ({ exec: async () => ({ metadata: sessionState.metadata }) }), exec: async () => ({ metadata: sessionState.metadata }) };
        },
        updateOne: () => ({ exec: async () => undefined }),
      },
    });

    const provenance = { relaySource: 'llm-relay', rockSessionId: 'relay-anthropic-2', relayed: true, agentBotId: 'agent-1' } as any;
    const call1 = async () =>
      service.completeForBotAnthropic('employee-a', 'agent-1', {
        messages: [{ role: 'user', content: '今天昆明天气怎么样' }],
        max_tokens: 64,
      }, provenance);
    const toolResultTurn = async () =>
      service.completeForBotAnthropic('employee-a', 'agent-1', {
        messages: [
          { role: 'user', content: '今天昆明天气怎么样' },
          { role: 'assistant', content: [{ type: 'tool_use', id: 'call_1', name: 'web_search', input: { queries: ['昆明天气'] } }] },
          { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call_1', content: 'Error: DeepSeek API error (HTTP 401)', is_error: true }] },
        ],
        max_tokens: 64,
      }, provenance);

    // 第 1 轮：真实 user → turn 1 + assistant(tool_use)
    const resp1 = async () => ({
      ok: true, status: 200, headers: { 'content-type': 'application/json' }, body: null,
      text: async () => JSON.stringify({ type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: 'call_1', name: 'web_search', input: { queries: ['昆明天气'] } }] }),
    });
    (service as any).proxyService.passthrough = resp1;
    await call1();

    // 工具续跑：末位是 tool_result → 不写新 user、不自增 turn，tool_result 挂到上一轮 assistant
    const resp2 = async () => ({
      ok: true, status: 200, headers: { 'content-type': 'application/json' }, body: null,
      text: async () => JSON.stringify({ type: 'message', role: 'assistant', content: [{ type: 'text', text: '换个方式查询' }] }),
    });
    (service as any).proxyService.passthrough = resp2;
    await toolResultTurn();

    const userMsgs = messages.filter((m) => m.role === 'user');
    expect(userMsgs).toHaveLength(1);
    expect(userMsgs[0].content).toBe('今天昆明天气怎么样');
    expect(sessionState.metadata.relayTurn).toBe(1);

    const resultParts = partStore.filter((p) => p.type === 'tool_result');
    expect(resultParts).toHaveLength(1);
    expect(resultParts[0].toolCallId).toBe('call_1');
    expect(resultParts[0].status).toBe('error');
    expect(resultParts[0].error).toBe('Error: DeepSeek API error (HTTP 401)');
    expect(resultParts[0].messageId).toBeTruthy();
  });

  it('anthropic relay：thinking 块落 reasoning part', async () => {
    const messages: any[] = [];
    const parts: any[] = [];
    const sessionState: { metadata: Record<string, any> } = { metadata: {} };
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { messages.push(doc); return doc; }, aggregate: async () => [] },
      agentPartModel: { create: async (doc: any) => { parts.push(doc); return doc; }, findOne: () => ({ lean: () => ({ exec: async () => null }) }) },
      agentSessionModel: {
        findOne: () => ({ lean: () => ({ exec: async () => sessionState }) }),
        findOneAndUpdate: (_q: any, update: any) => {
          if (update?.$inc?.['metadata.relayTurn']) sessionState.metadata.relayTurn = (sessionState.metadata.relayTurn ?? 0) + update.$inc['metadata.relayTurn'];
          if (update?.$set?.['metadata.relayLastUser'] !== undefined) sessionState.metadata.relayLastUser = update.$set['metadata.relayLastUser'];
          return { lean: () => ({ exec: async () => ({ metadata: sessionState.metadata }) }), exec: async () => ({ metadata: sessionState.metadata }) };
        },
        updateOne: () => ({ exec: async () => undefined }),
      },
      proxyService: {
        passthrough: async () => ({
          ok: true,
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: null,
          text: async () => JSON.stringify({
            type: 'message',
            role: 'assistant',
            content: [
              { type: 'thinking', thinking: 'The user is greeting me, respond warmly.' },
              { type: 'text', text: '你好！' },
            ],
          }),
        }),
      },
    });

    await service.completeForBotAnthropic(
      'employee-a',
      'agent-1',
      { messages: [{ role: 'user', content: '你好' }], max_tokens: 64 },
      { relaySource: 'llm-relay', rockSessionId: 'relay-anthropic-3', relayed: true, agentBotId: 'agent-1' },
    );

    const reasoningParts = parts.filter((p) => p.type === 'reasoning');
    expect(reasoningParts).toHaveLength(1);
    expect(reasoningParts[0].content).toBe('The user is greeting me, respond warmly.');
  });

  it('responses relay：流式 reasoning 事件落 reasoning part（不进正文）+ reasoning_tokens 进 session/llm_log', async () => {
    const messages: any[] = [];
    const parts: any[] = [];
    const sessionUpdates: any[] = [];
    const logs: any[] = [];
    const sessionState: { metadata: Record<string, any> } = { metadata: {} };
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { messages.push(doc); return doc; }, aggregate: async () => [] },
      agentPartModel: { create: async (doc: any) => { parts.push(doc); return doc; }, findOne: () => ({ lean: () => ({ exec: async () => null }) }) },
      llmLogService: { record: async (doc: any) => { logs.push(doc); return undefined; } },
      agentSessionModel: {
        findOne: () => ({ lean: () => ({ exec: async () => sessionState }) }),
        findOneAndUpdate: (_q: any, update: any) => {
          if (update?.$inc?.['metadata.relayTurn']) sessionState.metadata.relayTurn = (sessionState.metadata.relayTurn ?? 0) + update.$inc['metadata.relayTurn'];
          if (update?.$set?.['metadata.relayLastUser'] !== undefined) sessionState.metadata.relayLastUser = update.$set['metadata.relayLastUser'];
          return { lean: () => ({ exec: async () => ({ metadata: sessionState.metadata }) }), exec: async () => ({ metadata: sessionState.metadata }) };
        },
        updateOne: (_q: any, update: any) => { sessionUpdates.push(update); return { exec: async () => undefined }; },
      },
      proxyService: {
        passthrough: async () => ({
          ok: true,
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
          body: null,
          text: async () => [
            'data: {"type":"response.output_item.added","output_index":0,"item":{"type":"reasoning","id":"rs_1","summary":[]}}',
            'data: {"type":"response.reasoning_summary_text.delta","item_id":"rs_1","output_index":0,"delta":"Let me think"}',
            'data: {"type":"response.reasoning_summary_text.delta","item_id":"rs_1","output_index":0,"delta":" about this."}',
            'data: {"type":"response.output_item.done","output_index":0,"item":{"type":"reasoning","id":"rs_1","summary":[{"type":"summary_text","text":"Let me think about this."}]}}',
            'data: {"type":"response.output_text.delta","item_id":"msg_1","output_index":1,"delta":"done"}',
            'data: {"type":"response.completed","response":{"usage":{"input_tokens":10,"output_tokens":30,"total_tokens":40,"output_tokens_details":{"reasoning_tokens":20}}}}',
          ].join('\n'),
        }),
      },
    });

    await service.completeForBotResponses(
      'employee-a',
      'agent-1',
      { input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] }] },
      { relaySource: 'llm-relay', rockSessionId: 'relay-responses-1', relayed: true, agentBotId: 'agent-1' } as any,
    );

    const reasoningParts = parts.filter((p) => p.type === 'reasoning');
    expect(reasoningParts).toHaveLength(1);
    expect(reasoningParts[0].content).toBe('Let me think about this.');

    const assistantMsg = messages.find((m) => m.role === 'assistant');
    expect(assistantMsg).toBeTruthy();
    expect(assistantMsg.content).toBe('done');
    expect(assistantMsg.tokens.reasoning).toBe(20);

    const usageUpdate = sessionUpdates.find((u) => u.$inc?.['totalTokens.reasoning'] !== undefined);
    expect(usageUpdate.$inc['totalTokens.reasoning']).toBe(20);

    expect(logs).toHaveLength(1);
    expect(logs[0].tokens.reasoning).toBe(20);
  });

  it('responses relay：非流式 reasoning output 落 reasoning part（优先 summary）', async () => {
    const messages: any[] = [];
    const parts: any[] = [];
    const sessionState: { metadata: Record<string, any> } = { metadata: {} };
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { messages.push(doc); return doc; }, aggregate: async () => [] },
      agentPartModel: { create: async (doc: any) => { parts.push(doc); return doc; }, findOne: () => ({ lean: () => ({ exec: async () => null }) }) },
      agentSessionModel: {
        findOne: () => ({ lean: () => ({ exec: async () => sessionState }) }),
        findOneAndUpdate: (_q: any, update: any) => {
          if (update?.$inc?.['metadata.relayTurn']) sessionState.metadata.relayTurn = (sessionState.metadata.relayTurn ?? 0) + update.$inc['metadata.relayTurn'];
          if (update?.$set?.['metadata.relayLastUser'] !== undefined) sessionState.metadata.relayLastUser = update.$set['metadata.relayLastUser'];
          return { lean: () => ({ exec: async () => ({ metadata: sessionState.metadata }) }), exec: async () => ({ metadata: sessionState.metadata }) };
        },
        updateOne: () => ({ exec: async () => undefined }),
      },
      proxyService: {
        passthrough: async () => ({
          ok: true,
          status: 200,
          headers: {},
          body: null,
          text: async () => JSON.stringify({
            id: 'resp_1',
            output: [
              { type: 'reasoning', id: 'rs_1', summary: [{ type: 'summary_text', text: '推理摘要' }] },
              { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'ok' }] },
            ],
            usage: { input_tokens: 10, output_tokens: 20, total_tokens: 30, output_tokens_details: { reasoning_tokens: 8 } },
          }),
        }),
      },
    });

    await service.completeForBotResponses(
      'employee-a',
      'agent-1',
      { input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] }] },
      { relaySource: 'llm-relay', rockSessionId: 'relay-responses-2', relayed: true, agentBotId: 'agent-1' } as any,
    );

    const reasoningParts = parts.filter((p) => p.type === 'reasoning');
    expect(reasoningParts).toHaveLength(1);
    expect(reasoningParts[0].content).toBe('推理摘要');

    const assistantMsg = messages.find((m) => m.role === 'assistant');
    expect(assistantMsg).toBeTruthy();
    expect(assistantMsg.content).toBe('ok');
  });

  it('relay 路径：assistant stepIndex 按轮递增且换轮重置，无正文不回退 [工具调用]，part 带计时', async () => {
    const messages: any[] = [];
    const parts: any[] = [];
    const sessionState: { metadata: Record<string, any> } = { metadata: {} };
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { messages.push(doc); return doc; }, aggregate: async () => [] },
      agentPartModel: { create: async (doc: any) => { parts.push(doc); return doc; }, findOne: () => ({ lean: () => ({ exec: async () => null }) }) },
      agentSessionModel: {
        findOne: () => ({ lean: () => ({ exec: async () => sessionState }) }),
        findOneAndUpdate: (_q: any, update: any) => {
          if (update?.$inc?.['metadata.relayTurn']) sessionState.metadata.relayTurn = (sessionState.metadata.relayTurn ?? 0) + update.$inc['metadata.relayTurn'];
          if (update?.$inc?.['metadata.relayStep']) sessionState.metadata.relayStep = (sessionState.metadata.relayStep ?? 0) + update.$inc['metadata.relayStep'];
          if (update?.$set?.['metadata.relayLastUser'] !== undefined) sessionState.metadata.relayLastUser = update.$set['metadata.relayLastUser'];
          if (update?.$set?.['metadata.relayStep'] !== undefined) sessionState.metadata.relayStep = update.$set['metadata.relayStep'];
          return { lean: () => ({ exec: async () => ({ metadata: sessionState.metadata }) }), exec: async () => ({ metadata: sessionState.metadata }) };
        },
        updateOne: () => ({ exec: async () => undefined }),
      },
      proxyService: {
        passthrough: async () => ({
          ok: true,
          status: 200,
          headers: {},
          body: null,
          text: async () => JSON.stringify({
            id: 'chatcmpl-1',
            choices: [{ index: 0, message: { role: 'assistant', content: '', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'bash', arguments: '{"cmd":"ls"}' } }] }, finish_reason: 'tool_calls' }],
            usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
          }),
        }),
      },
    });

    const provenance = { relaySource: 'llm-relay', rockSessionId: 'relay-step-1', relayed: true, agentBotId: 'agent-1' } as any;
    // 第 1 轮两次 assistant 调用（首次提问 + 工具续跑）
    await service.completeForBot('employee-a', 'agent-1', { messages: [{ role: 'user', content: 'A' }] }, provenance);
    await service.completeForBot('employee-a', 'agent-1', { messages: [{ role: 'user', content: 'A' }, { role: 'assistant', content: '' }, { role: 'tool', content: 'r' }] }, provenance);
    // 第 2 轮一次 assistant 调用
    await service.completeForBot('employee-a', 'agent-1', { messages: [{ role: 'user', content: 'A' }, { role: 'assistant', content: '' }, { role: 'user', content: 'B' }] }, provenance);

    const assistantMsgs = messages.filter((m) => m.role === 'assistant');
    expect(assistantMsgs).toHaveLength(3);
    expect(assistantMsgs.map((m) => m.stepIndex)).toEqual([1, 2, 1]);
    // 无正文不回退 [工具调用]
    expect(assistantMsgs[0].content).toBe('');
    expect(assistantMsgs[0].finish).toBe('tool-calls');

    const callParts = parts.filter((p) => p.type === 'tool_call');
    expect(callParts).toHaveLength(3);
    expect(callParts[0].messageId).toBe(assistantMsgs[0].id);
    expect(callParts[0].startedAt).toBeInstanceOf(Date);
    expect(callParts[0].endedAt).toBeInstanceOf(Date);
    expect(callParts[0].endedAt.getTime()).toBeGreaterThanOrEqual(callParts[0].startedAt.getTime());
  });

  it('非 relay 路径（relaySource=llm-adapter）：不重建消息', async () => {
    const messages: any[] = [];
    const service = buildService({
      agentMessageModel: { create: async (doc: any) => { messages.push(doc); return doc; }, aggregate: async () => [] },
      proxyService: {
        passthrough: async () => ({
          ok: true,
          status: 200,
          headers: {},
          body: null,
          text: async () => JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }),
        }),
      },
    });
    await service.completeForBot(
      'employee-a',
      'agent-1',
      { messages: [{ role: 'user', content: 'hi' }] },
      { relaySource: 'llm-adapter', rockSessionId: 'ds-1', relayed: true, agentBotId: 'agent-1' },
    );
    expect(messages).toHaveLength(0);
  });

  it('getSkillForBot：绑定池内 skill 返回全文，池外/未拥有 bot 拒绝', async () => {
    const assistant = { ...agent, skills: ['skill-1'] };
    const service = buildService({
      seatClaimService: { listEmployeeBotIds: async () => ['agent-1'], resolveAgentIdByIdentifier: async (id: string) => id },
      agentModel: { findOne: () => ({ exec: async () => assistant }) },
      skillModel: {
        findOne: (q: any) => ({
          lean: () => ({
            exec: async () => (q.slug === 'rock-runner-detection'
              ? { id: 'skill-1', name: '检测编排', slug: 'rock-runner-detection', content: '检测正文' }
              : null),
          }),
        }),
      },
    });
    const skill = await service.getSkillForBot('employee-a', 'agent-1', 'rock-runner-detection');
    expect(skill.content).toBe('检测正文');
    await expect(service.getSkillForBot('employee-a', 'agent-1', 'unbound-slug')).rejects.toThrow(ForbiddenException);
  });

  it('getSkillForBot：员工不拥有该 bot 时抛 403', async () => {
    const service = buildService({
      seatClaimService: { listEmployeeBotIds: async () => [], resolveAgentIdByIdentifier: async (id: string) => id },
    });
    await expect(service.getSkillForBot('employee-a', 'agent-1', 'rock-runner-detection')).rejects.toThrow(ForbiddenException);
  });
});
