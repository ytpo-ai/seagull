import { NotFoundException } from '@nestjs/common';
import { ConnectorClientService } from './connector-client.service';

describe('ConnectorClientService', () => {
  function buildService() {
    const store = new Map<string, any>();
    const makeDoc = (rec: any) => {
      const doc = {
        ...rec,
        save: async () => {
          store.set(doc.clientId, doc);
          return doc;
        },
      };
      return doc;
    };
    const findOneQuery = (rec: any | null) => ({
      exec: async () => (rec ? makeDoc(rec) : null),
      lean: () => ({ exec: async () => (rec ? { ...rec } : null) }),
    });
    const model: any = {
      create: async (input: any) => {
        const doc = { ...input, _id: 'id-1', createdAt: new Date() };
        store.set(doc.clientId, doc);
        return doc;
      },
      findOne: ({ clientId, keyHash, employeeId, isActive }: any) => {
        if (clientId !== undefined && employeeId !== undefined) {
          return findOneQuery(
            [...store.values()].find((d) => d.clientId === clientId && d.employeeId === employeeId) ?? null,
          );
        }
        if (clientId !== undefined) {
          return findOneQuery(
            [...store.values()].find((d) => d.clientId === clientId && d.isActive === isActive) ?? null,
          );
        }
        if (keyHash !== undefined) {
          return findOneQuery(
            [...store.values()].find((d) => d.keyHash === keyHash && d.isActive === isActive) ?? null,
          );
        }
        return findOneQuery(null);
      },
      find: ({ employeeId }: any) => ({
        sort: () => ({
          lean: () => ({
            exec: async () =>
              [...store.values()].filter((d) => !employeeId || d.employeeId === employeeId),
          }),
        }),
      }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const internalApiClient: any = {
      markEmployeeOnboardingInProgress: async () => undefined,
    };
    return { service: new ConnectorClientService(model, internalApiClient), store };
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

  it('listByEmployee：返回员工客户端脱敏列表（不含 key/keyHash）', async () => {
    const { service } = buildService();
    await service.register('emp-a', 'w1');
    await service.register('emp-a', 'w2');
    await service.register('emp-b', 'w3');
    const clients = await service.listByEmployee('emp-a');
    expect(clients.map((c) => c.name).sort()).toEqual(['w1', 'w2']);
    expect(clients[0]).not.toHaveProperty('key');
    expect(clients[0]).not.toHaveProperty('keyHash');
    expect(clients[0].keyPrefix).toMatch(/^sk-connector-/);
  });

  it('revoke：仅本人可吊销，他人/不存在抛 404', async () => {
    const { service } = buildService();
    const registered = await service.register('emp-a', 'w1');
    const revoked = await service.revoke(registered.clientId, 'emp-a');
    expect(revoked.isActive).toBe(false);
    await expect(service.revoke(registered.clientId, 'emp-b')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.revoke('missing-id', 'emp-a')).rejects.toBeInstanceOf(NotFoundException);
  });
});
