import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { AgentHandoverService } from './agent-handover.service';

describe('AgentHandoverService', () => {
  const makeService = (overrides: {
    agentModel?: any;
    agentMemoryModel?: any;
    handoverModel?: any;
  } = {}) => {
    const agentModel = overrides.agentModel || {
      findOne: () => ({ exec: async () => null }),
      updateOne: () => ({ exec: async () => ({ matchedCount: 1 }) }),
    };
    const agentMemoryModel = overrides.agentMemoryModel || {
      find: () => ({ lean: () => ({ exec: async () => [] }) }),
      updateMany: () => ({ exec: async () => ({ modifiedCount: 0 }) }),
    };
    const handoverModel = overrides.handoverModel || {
      create: async (doc: any) => doc,
      find: () => ({ lean: () => ({ exec: async () => [] }) }),
    };
    return new AgentHandoverService(agentModel, agentMemoryModel, handoverModel);
  };

  const activeMemory = (id: string, memoryRefId: string) => ({ id, memoryRefId });

  it('handover: inherits active memories, freezes them, archives from agent, creates record', async () => {
    let updatedAgent: any = null;
    let updatedMemory: any = null;
    const service = makeService({
      agentModel: {
        findOne: (query: any) => ({
          exec: async () => {
            const id = query.id || query.$or?.[1]?.id;
            if (id === 'agent-a') return { id: 'agent-a', skills: ['s1'], lifecycleStatus: 'active' };
            if (id === 'agent-b') return { id: 'agent-b', lifecycleStatus: 'active' };
            return null;
          },
        }),
        updateOne: (_q: any, patch: any) => ({
          exec: async () => {
            updatedAgent = patch;
            return { matchedCount: 1 };
          },
        }),
      },
      agentMemoryModel: {
        find: () => ({ lean: () => ({ exec: async () => [activeMemory('m1', 'mem0-1'), activeMemory('m2', 'mem0-2')] }) }),
        updateMany: (_q: any, patch: any) => ({
          exec: async () => {
            updatedMemory = patch;
            return { modifiedCount: 2 };
          },
        }),
      },
    });

    const record = await service.handover({
      fromAgentId: 'agent-a',
      toAgentId: 'agent-b',
      reason: 'role-change',
      triggeredBy: 'hr-1',
    });

    expect(record.fromAgentId).toBe('agent-a');
    expect(record.toAgentId).toBe('agent-b');
    expect(record.status).toBe('completed');
    expect(record.inherited.memoryRefs).toEqual(['mem0-1', 'mem0-2']);
    expect(record.inherited.evaluations).toEqual(['m1', 'm2']);
    expect(updatedMemory).toEqual({ $set: { status: 'superseded' } });
    expect(updatedAgent.$set).toMatchObject({ lifecycleStatus: 'superseded', isActive: false });
  });

  it('rejects handover to self', async () => {
    const service = makeService();
    await expect(
      service.handover({ fromAgentId: 'a', toAgentId: 'a', reason: 'role-change', triggeredBy: 'hr' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects handover when from agent missing', async () => {
    const service = makeService();
    await expect(
      service.handover({ fromAgentId: 'missing', toAgentId: 'b', reason: 'role-change', triggeredBy: 'hr' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects handover when to agent is not active', async () => {
    const service = makeService({
      agentModel: {
        findOne: (query: any) => ({
          exec: async () => {
            const id = query.id || query.$or?.[1]?.id;
            if (id === 'agent-a') return { id: 'agent-a', lifecycleStatus: 'active' };
            if (id === 'agent-b') return { id: 'agent-b', lifecycleStatus: 'superseded' };
            return null;
          },
        }),
        updateOne: async () => ({ matchedCount: 1 }),
      },
    });
    await expect(
      service.handover({ fromAgentId: 'agent-a', toAgentId: 'agent-b', reason: 'role-change', triggeredBy: 'hr' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects handover when from agent has no inheritable active memories', async () => {
    const service = makeService({
      agentModel: {
        findOne: (query: any) => ({
          exec: async () => {
            const id = query.id || query.$or?.[1]?.id;
            if (id === 'agent-a') return { id: 'agent-a', lifecycleStatus: 'active' };
            if (id === 'agent-b') return { id: 'agent-b', lifecycleStatus: 'active' };
            return null;
          },
        }),
        updateOne: async () => ({ matchedCount: 1 }),
      },
    });
    await expect(
      service.handover({ fromAgentId: 'agent-a', toAgentId: 'agent-b', reason: 'role-change', triggeredBy: 'hr' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('resolves inherited source agent ids from completed handovers', async () => {
    const service = makeService({
      handoverModel: {
        create: async (doc: any) => doc,
        find: () => ({
          lean: () => ({
            exec: async () => [
              { fromAgentId: 'agent-a', toAgentId: 'agent-b', status: 'completed' },
              { fromAgentId: 'agent-a', toAgentId: 'agent-b', status: 'completed' },
            ],
          }),
        }),
      },
    });
    const sources = await service.resolveInheritedSourceAgentIds('agent-b');
    expect(sources).toEqual(['agent-a']);
  });
});
