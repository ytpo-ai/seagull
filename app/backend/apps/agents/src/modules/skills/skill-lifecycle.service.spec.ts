import { SkillLifecycleService } from './skill-lifecycle.service';
import { SkillSynthesisService } from './skill-synthesis.service';

describe('SkillLifecycleService', () => {
  function buildService() {
    const model: any = {
      findOneAndUpdate: () => ({ exec: async () => null }),
      updateMany: () => ({ exec: async () => ({ modifiedCount: 1 }) }),
    };
    const operationLogModel: any = {
      create: async () => ({}),
    };
    return new SkillLifecycleService(model, operationLogModel);
  }

  it('promote：非 candidate 返回 null → NotFound', async () => {
    const service = buildService();
    await expect(service.promote('s1')).rejects.toThrow(/Candidate skill not found/);
  });

  it('migrateLegacyStatuses 迁移 experimental→candidate、disabled→deprecated', async () => {
    const service = buildService();
    const result = await service.migrateLegacyStatuses();
    expect(result.candidate).toBe(1);
    expect(result.deprecated).toBe(1);
  });
});

describe('SkillSynthesisService', () => {
  function buildService(overrides: { create?: any } = {}) {
    const model: any = {
      create: overrides.create || (async (doc: any) => ({ ...doc, _id: 'mongo-id' })),
    };
    return new SkillSynthesisService(model);
  }

  it('synthesizeCandidate 生成 candidate + provenance(source=hr-synthesis, refRunIds)', async () => {
    let created: any;
    const service = buildService({
      create: async (doc: any) => {
        created = doc;
        return doc;
      },
    });
    const skill = await service.synthesizeCandidate({
      name: 'Reusable Deploy Check',
      description: '部署前必检清单',
      content: '# steps\n1. run tests',
      refRunIds: ['run-1', 'run-2'],
    });
    expect(created.status).toBe('candidate');
    expect(created.provenance.source).toBe('hr-synthesis');
    expect(created.provenance.refRunIds).toEqual(['run-1', 'run-2']);
    expect(skill.slug).toBe('reusable-deploy-check');
  });

  it('synthesizeCandidate 缺 name/description → BadRequest', async () => {
    const service = buildService();
    await expect(service.synthesizeCandidate({ name: '', description: '' })).rejects.toThrow(
      /name and description are required/,
    );
  });
});
