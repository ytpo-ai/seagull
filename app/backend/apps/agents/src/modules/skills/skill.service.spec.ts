import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SkillService } from './skill.service';

declare const describe: any;
declare const it: any;
declare const expect: any;
declare const jest: any;

const queryResult = <T>(value: T) => {
  const chain: any = {
    exec: jest.fn().mockResolvedValue(value),
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
  };
  return chain;
};

describe('SkillService', () => {
  const createService = () => {
    const skillModel = {
      create: jest.fn(),
      findOne: jest.fn(),
      findOneAndUpdate: jest.fn(),
      find: jest.fn(),
      deleteOne: jest.fn(),
    };
    const agentModel = {
      findById: jest.fn(),
      findOne: jest.fn(),
      findOneAndUpdate: jest.fn(),
      find: jest.fn(),
      updateMany: jest.fn(),
    };
    const skillDocLoaderService = {
      loadDocs: jest.fn().mockResolvedValue([]),
      getWorkspaceRootPath: jest.fn().mockReturnValue('/repo'),
    };
    const memoEventBus = {
      emit: jest.fn(),
    };
    const redisService = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(1),
    };

    const service = new SkillService(
      skillModel as any,
      agentModel as any,
      skillDocLoaderService as any,
      memoEventBus as any,
      redisService as any,
    );

    return { service, skillModel, agentModel, skillDocLoaderService, memoEventBus, redisService };
  };

  it('stores content hash metadata when creating skill', async () => {
    const { service, skillModel, redisService } = createService();
    skillModel.create.mockImplementation(async (payload: any) => ({ ...payload }));

    const created = await service.createSkill({
      name: 'UI Guidelines',
      description: 'Web review checklist',
      content: '# title\ncontent',
    });

    expect(created.content).toBe('# title\ncontent');
    expect(created.contentType).toBe('text/markdown');
    expect(created.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(created.contentSize).toBeGreaterThan(0);
    expect(redisService.set).toHaveBeenCalled();
  });

  it('loads skill detail without content by default', async () => {
    const { service, skillModel, redisService } = createService();
    redisService.get.mockResolvedValueOnce(null);
    skillModel.findOne.mockReturnValue(
      queryResult({ id: 's1', name: 'Skill', description: 'desc', content: 'hidden' }),
    );

    await service.getSkillById('s1');

    expect(skillModel.findOne).toHaveBeenCalledWith({ id: 's1' }, { content: 0 });
  });

  it('returns skill content from redis cache first', async () => {
    const { service, redisService, skillModel } = createService();
    redisService.get
      .mockResolvedValueOnce('hash-1')
      .mockResolvedValueOnce(
        JSON.stringify({
          content: '# cached',
          contentType: 'text/markdown',
          contentHash: 'hash-1',
          contentSize: 8,
        }),
      );

    const result = await service.getSkillContentById('s1');

    expect(result.content).toBe('# cached');
    expect(skillModel.findOne).not.toHaveBeenCalled();
  });

  it('syncs skill docs from markdown into db', async () => {
    const { service, skillModel, skillDocLoaderService } = createService();
    skillDocLoaderService.loadDocs.mockResolvedValueOnce([
      {
        filePath: '/tmp/docs/skill/runtime.md',
        name: 'Agent Runtime Baseline',
        slug: 'agent-runtime-baseline',
        description: 'Runtime baseline skill',
        category: 'general',
        tags: ['runtime'],
        metadata: { author: 'test' },
        content: '# Runtime',
        contentType: 'text/markdown',
        contentHash: 'hash-1',
        contentSize: 9,
      },
    ]);
    skillModel.findOne.mockReturnValue(queryResult(null));
    skillModel.create.mockImplementation(async (payload: any) => ({ ...payload }));

    const result = await service.syncSkillDocsToDb();

    expect(result.scanned).toBe(1);
    expect(result.inserted).toBe(1);
    expect(result.updated).toBe(0);
    expect(result.failed).toBe(0);
    expect(skillModel.create).toHaveBeenCalled();
  });

  it('detects new and updated seed skill docs without writing', async () => {
    const { service, skillModel, skillDocLoaderService } = createService();
    skillDocLoaderService.loadDocs.mockResolvedValueOnce([
      {
        filePath: '/repo/app/data/seed/skills/new-skill.md',
        name: 'New Skill',
        slug: 'new-skill',
        description: 'brand new',
        tags: [],
        content: '# new',
        contentType: 'text/markdown',
        contentHash: 'hash-new',
        contentSize: 5,
      },
      {
        filePath: '/repo/app/data/seed/skills/existing-skill.md',
        name: 'Existing Skill',
        slug: 'existing-skill',
        description: 'changed body',
        tags: ['seed'],
        content: '# changed',
        contentType: 'text/markdown',
        contentHash: 'hash-changed',
        contentSize: 9,
      },
    ]);
    skillModel.find.mockReturnValue(
      queryResult([
        {
          slug: 'existing-skill',
          name: 'Existing Skill',
          description: 'old body',
          tags: ['seed'],
          status: 'active',
          metadata: {},
          content: '# old',
          contentType: 'text/markdown',
          contentHash: 'hash-old',
          contentSize: 5,
        },
      ]),
    );

    const result = await service.detectSkillDocChanges();

    expect(result.scanned).toBe(2);
    expect(result.unchanged).toBe(0);
    const newEntry = result.changes.find((item) => item.slug === 'new-skill');
    const updatedEntry = result.changes.find((item) => item.slug === 'existing-skill');
    expect(newEntry?.changeType).toBe('new');
    expect(updatedEntry?.changeType).toBe('updated');
    expect(updatedEntry?.changedFields).toContain('content');
    expect(updatedEntry?.filePath).toBe('app/data/seed/skills/existing-skill.md');
    expect(skillModel.create).not.toHaveBeenCalled();
  });

  it('stores activationTags separately from tags on create', async () => {
    const { service, skillModel } = createService();
    skillModel.create.mockImplementation(async (payload: any) => ({ ...payload }));

    const created = await service.createSkill({
      name: 'Tagged',
      description: 'desc',
      tags: ['onboarding', 'meeting'],
      activationTags: ['1:rock:must'],
    });

    expect(created.tags).toEqual(['onboarding', 'meeting']);
    expect(created.activationTags).toEqual(['1:rock:must']);
  });

  it('does not flag seed change when only system properties differ', async () => {
    const { service, skillModel, skillDocLoaderService } = createService();
    skillDocLoaderService.loadDocs.mockResolvedValueOnce([
      {
        filePath: '/repo/app/data/seed/skills/rd-worker.md',
        name: 'RD Worker',
        slug: 'rd-worker',
        description: 'desc',
        category: 'general',
        tags: ['rd-worker'],
        metadata: { author: 'test' },
        deployToExecutor: true,
        content: '# body',
        contentType: 'text/markdown',
        contentHash: 'hash-a',
        contentSize: 6,
      },
    ]);
    skillModel.find.mockReturnValue(
      queryResult([
        {
          slug: 'rd-worker',
          name: 'RD Worker',
          description: 'desc',
          category: 'general',
          tags: ['rd-worker'],
          status: 'active',
          metadata: { author: 'test' },
          deployToExecutor: false,
          content: '# body',
          contentType: 'text/markdown',
          contentHash: 'hash-a',
          contentSize: 6,
        },
      ]),
    );

    const result = await service.detectSkillDocChanges();

    expect(result.unchanged).toBe(1);
    expect(result.changes).toEqual([]);
  });

  it('sync update path does not overwrite system properties', async () => {
    const { service, skillModel, agentModel, skillDocLoaderService } = createService();
    skillDocLoaderService.loadDocs.mockResolvedValueOnce([
      {
        filePath: '/repo/app/data/seed/skills/rd-worker.md',
        name: 'RD Worker',
        slug: 'rd-worker',
        description: 'desc',
        category: 'general',
        tags: ['rd-worker'],
        metadata: { author: 'test' },
        deployToExecutor: true,
        content: '# body new',
        contentType: 'text/markdown',
        contentHash: 'hash-new',
        contentSize: 9,
      },
    ]);
    skillModel.findOne.mockReturnValue(
      queryResult({ id: 's-rd', slug: 'rd-worker', content: '# body old', contentHash: 'hash-old' }),
    );
    let capturedUpdatePayload: any;
    skillModel.findOneAndUpdate.mockImplementation((_query: any, payload: any) => {
      capturedUpdatePayload = payload;
      return queryResult({ ...payload, id: 's-rd' });
    });
    agentModel.find.mockReturnValue(queryResult([]));

    const result = await service.syncSkillDocsToDb();

    expect(result.updated).toBe(1);
    expect(capturedUpdatePayload).not.toHaveProperty('status');
    expect(capturedUpdatePayload).not.toHaveProperty('deployToExecutor');
    expect(capturedUpdatePayload).not.toHaveProperty('builtinForAllBots');
    expect(capturedUpdatePayload).not.toHaveProperty('perBotIdentity');
  });

  it('syncs only the selected slugs', async () => {
    const { service, skillModel, skillDocLoaderService } = createService();
    skillDocLoaderService.loadDocs.mockResolvedValueOnce([
      {
        filePath: '/repo/app/data/seed/skills/alpha.md',
        name: 'Alpha',
        slug: 'alpha',
        description: 'alpha skill',
        content: '# alpha',
        contentType: 'text/markdown',
        contentHash: 'hash-alpha',
        contentSize: 7,
      },
      {
        filePath: '/repo/app/data/seed/skills/beta.md',
        name: 'Beta',
        slug: 'beta',
        description: 'beta skill',
        content: '# beta',
        contentType: 'text/markdown',
        contentHash: 'hash-beta',
        contentSize: 6,
      },
    ]);
    skillModel.findOne.mockReturnValue(queryResult(null));
    skillModel.create.mockImplementation(async (payload: any) => ({ ...payload }));

    const result = await service.syncSkillDocsToDb({ slugs: ['alpha'] });

    expect(result.inserted).toBe(1);
    expect(result.synced).toEqual(['alpha']);
    expect(skillModel.create).toHaveBeenCalledTimes(1);
    expect(skillModel.create.mock.calls[0][0].slug).toBe('alpha');
  });

  it('backfills builtin skill to all agents after sync', async () => {
    const { service, skillModel, agentModel, skillDocLoaderService } = createService();
    skillDocLoaderService.loadDocs.mockResolvedValueOnce([
      {
        filePath: '/repo/app/data/seed/skills/receipt.md',
        name: 'Receipt',
        slug: 'receipt',
        description: 'builtin skill',
        content: '# receipt',
        contentType: 'text/markdown',
        contentHash: 'hash-receipt',
        contentSize: 9,
        builtinForAllBots: true,
      },
    ]);
    skillModel.findOne.mockReturnValue(queryResult(null));
    skillModel.create.mockImplementation(async (payload: any) => ({ ...payload, id: 'skill-receipt' }));
    agentModel.updateMany.mockReturnValue(queryResult({ modifiedCount: 3 }));

    const result = await service.syncSkillDocsToDb();

    expect(result.inserted).toBe(1);
    expect(agentModel.updateMany).toHaveBeenCalledWith(
      {},
      { $addToSet: { skills: 'skill-receipt', defaultActiveSkillIds: 'skill-receipt' } },
    );
  });

  it('assigns skill by writing into agent.skills', async () => {
    const { service, agentModel, skillModel, memoEventBus } = createService();
    agentModel.findById.mockReturnValue(queryResult({ _id: 'mongo-a1', id: 'a1', skills: [] }));
    skillModel.findOne.mockReturnValue(queryResult({ id: 's1', name: 'Security Audit' }));
    agentModel.findOneAndUpdate.mockReturnValue(queryResult({ id: 'a1', skills: ['s1'] }));
    skillModel.find.mockReturnValue(queryResult([]));

    const result = await service.assignSkillToAgent('a1', 's1');

    expect(agentModel.findOneAndUpdate).toHaveBeenCalled();
    expect(result.enabled).toBe(true);
    expect(result.skills).toEqual(['s1']);
    expect(memoEventBus.emit).toHaveBeenCalled();
  });

  it('updateSkill unsets empty activationTags/projectId/promptTemplateRef without $set conflict', async () => {
    const { service, skillModel, agentModel } = createService();
    const existed = {
      id: 's1',
      name: 'Skill',
      slug: 'skill',
      description: 'desc',
      status: 'active',
      tags: [],
      activationTags: [],
      metadata: {},
      content: '# body',
      contentType: 'text/markdown',
      contentHash: 'hash',
      builtinForAllBots: true,
      deployToExecutor: false,
      perBotIdentity: false,
    };
    skillModel.findOne.mockReturnValue(queryResult(existed));
    agentModel.find.mockReturnValue(queryResult([]));

    let capturedUpdatePayload: any;
    skillModel.findOneAndUpdate.mockImplementation((_query: any, payload: any) => {
      capturedUpdatePayload = payload;
      return queryResult({ ...payload, id: 's1' });
    });

    await service.updateSkill('s1', {
      activationTags: [],
      projectId: '',
      promptTemplateRef: null as any,
      builtinForAllBots: true,
      deployToExecutor: true,
    });

    // 这三个字段要用 $unset 清除，且不能与 $set 的顶层字段并存（否则 MongoDB 报 path 冲突 → 500）
    expect(capturedUpdatePayload).not.toHaveProperty('activationTags');
    expect(capturedUpdatePayload).not.toHaveProperty('projectId');
    expect(capturedUpdatePayload).not.toHaveProperty('promptTemplateRef');
    expect(capturedUpdatePayload.$unset).toMatchObject({
      activationTags: 1,
      projectId: 1,
      promptTemplateRef: 1,
    });
    // 其余系统属性照常写库
    expect(capturedUpdatePayload.builtinForAllBots).toBe(true);
    expect(capturedUpdatePayload.deployToExecutor).toBe(true);
  });

  it('throws not found when assigning to missing agent', async () => {
    const { service, agentModel } = createService();
    agentModel.findById.mockReturnValue(queryResult(null));
    agentModel.findOne.mockReturnValue(queryResult(null));

    await expect(service.assignSkillToAgent('missing-agent', 's1')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('SkillService prompt template ref normalization', () => {
  it('normalizes valid promptTemplateRef', () => {
    const service = Object.create(SkillService.prototype) as SkillService;
    const normalized = service['normalizePromptTemplateRef']({
      scene: ' technical ',
      role: ' engineering:backend-developer ',
    });

    expect(normalized).toEqual({
      scene: 'technical',
      role: 'engineering:backend-developer',
    });
  });

  it('returns undefined when promptTemplateRef is undefined', () => {
    const service = Object.create(SkillService.prototype) as SkillService;
    expect(service['normalizePromptTemplateRef'](undefined)).toBeUndefined();
  });

  it('throws when promptTemplateRef is invalid', () => {
    const service = Object.create(SkillService.prototype) as SkillService;
    expect(() => service['normalizePromptTemplateRef']({ scene: '', role: 'engineering:backend-developer' })).toThrow(
      BadRequestException,
    );
  });
});
