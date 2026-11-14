import { ConnectorClientService } from './connector-client.service';

describe('ConnectorClientService', () => {
  function buildService() {
    const store = new Map<string, any>();
    const findDoc = (predicate: (d: any) => boolean) => {
      const rec = [...store.values()].find(predicate) ?? null;
      return {
        exec: async () => rec,
        lean: () => ({ exec: async () => (rec ? { ...rec } : null) }),
      };
    };
    const model: any = {
      create: async (input: any) => {
        const doc = { ...input, _id: 'id-1', createdAt: new Date() };
        store.set(doc.clientId, doc);
        return doc;
      },
      findOne: ({ clientId, keyHash, isActive }: any) =>
        findDoc((d) => {
          if (clientId !== undefined) return d.clientId === clientId && d.isActive === isActive;
          if (keyHash !== undefined) return d.keyHash === keyHash && d.isActive === isActive;
          return false;
        }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    return { service: new ConnectorClientService(model), store };
  }

  it('register 返回 clientId + 员工级明文 key（仅一次）', async () => {
    const { service } = buildService();
    const result = await service.register('emp-a', 'workbench');
    expect(result.clientId).toBeTruthy();
    expect(result.employeeId).toBe('emp-a');
    expect(result.key).toMatch(/^sk-connector-/);
  });

  it('resolveClientByKey 解析员工级身份，未知 key 返回 null', async () => {
    const { service } = buildService();
    const registered = await service.register('emp-a', 'workbench');
    const resolved = await service.resolveClientByKey(registered.key);
    expect(resolved).toEqual({ clientId: registered.clientId, employeeId: 'emp-a' });
    await expect(service.resolveClientByKey('sk-connector-bogus')).resolves.toBeNull();
  });
});
