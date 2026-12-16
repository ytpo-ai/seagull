import { ProjectsService } from './projects.service';

interface ProjectDoc {
  id: string;
  name: string;
  slug?: string;
  botAuthKey?: string;
  _id: string;
  save: () => Promise<ProjectDoc>;
}

/** Build a ProjectsService backed by an in-memory project store (logical id = Mongo id). */
function buildService(initial: Array<{ id: string; name: string; botAuthKey?: string }>) {
  const docs: ProjectDoc[] = initial.map((p) => ({
    ...p,
    _id: p.id,
    save: async function (this: ProjectDoc) {
      return this;
    },
  }));

  const chain = {
    select: () => chain,
    sort: () => chain,
    lean: () => chain,
    exec: async () => docs,
  };

  const projectModel: any = {
    find: () => chain,
    findOne: () => ({ exec: async () => null }),
    findOneAndUpdate: (query: { id: string }, update: { botAuthKey?: string; updatedAt?: Date }) => ({
      exec: async () => {
        const doc = docs.find((d) => d.id === query.id);
        if (!doc) return null;
        if (update.botAuthKey !== undefined) doc.botAuthKey = update.botAuthKey;
        return doc;
      },
    }),
  };

  const service = new ProjectsService(
    projectModel,
    {} as any,
    {} as any,
    {} as any,
  );
  return { service, docs };
}

describe('ProjectsService botAuthKey', () => {
  it('getBotAuthKeys 返回已有 key，并为存量缺失懒生成回写', async () => {
    const { service, docs } = buildService([
      { id: 'p1', name: 'One', botAuthKey: 'sk-proj-existing' },
      { id: 'p2', name: 'Two' },
    ]);

    const keys = await service.getBotAuthKeys(['p1', 'p2']);

    expect(keys.p1).toBe('sk-proj-existing');
    expect(keys.p2).toMatch(/^sk-proj-/);
    // 懒生成的 key 已写回文档。
    expect(docs.find((d) => d.id === 'p2')?.botAuthKey).toBe(keys.p2);
  });

  it('rotateBotAuthKey 返回新 key 并覆盖旧 key（旧 key 失效）', async () => {
    const { service, docs } = buildService([{ id: 'p1', name: 'One', botAuthKey: 'sk-proj-old' }]);

    const { botAuthKey } = await service.rotateBotAuthKey('p1', null);

    expect(botAuthKey).toMatch(/^sk-proj-/);
    expect(botAuthKey).not.toBe('sk-proj-old');
    expect(docs.find((d) => d.id === 'p1')?.botAuthKey).toBe(botAuthKey);
  });

  it('listProjectSecrets 返回 id → botAuthKey（内部调用取全部可见）', async () => {
    const { service } = buildService([
      { id: 'p1', name: 'One', botAuthKey: 'sk-proj-a' },
      { id: 'p2', name: 'Two', botAuthKey: 'sk-proj-b' },
    ]);

    const secrets = await service.listProjectSecrets(null);

    expect(secrets).toEqual([
      { id: 'p1', botAuthKey: 'sk-proj-a' },
      { id: 'p2', botAuthKey: 'sk-proj-b' },
    ]);
  });

  it('getAllProjects 响应不含 botAuthKey', async () => {
    const { service } = buildService([{ id: 'p1', name: 'One', botAuthKey: 'sk-proj-secret' }]);

    const projects = await service.getAllProjects(null);

    expect(projects).toHaveLength(1);
    expect(projects[0]).not.toHaveProperty('botAuthKey');
    expect(projects[0].id).toBe('p1');
  });
});
