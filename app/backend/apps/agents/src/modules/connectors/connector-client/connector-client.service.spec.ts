import { NotFoundException } from '@nestjs/common';
import { ConnectorClientService } from './connector-client.service';

describe('ConnectorClientService', () => {
  function buildService() {
    const store = new Map<string, any>();
    const updateCalls: Array<{ filter: any; update: any }> = [];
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
      find: (filter: any = {}) => {
        const { employeeId, lastHeartbeatAt } = filter || {};
        return {
          sort: () => ({
            lean: () => ({
              exec: async () =>
                [...store.values()].filter((d) => {
                  if (employeeId && d.employeeId !== employeeId) return false;
                  if (lastHeartbeatAt && !d.lastHeartbeatAt) return false;
                  return true;
                }),
            }),
          }),
        };
      },
      updateOne: (filter: any, update: any) => {
        updateCalls.push({ filter, update });
        const clientId = filter?.clientId;
        if (clientId) {
          const doc = store.get(clientId);
          if (doc) Object.assign(doc, update?.$set || {});
        }
        return { exec: async () => undefined };
      },
    };
    const internalApiClient: any = {
      markEmployeeOnboardingInProgress: async () => undefined,
    };
    const sessionModel: any = {
      aggregate: () => ({ exec: async () => [] }),
      find: () => ({ sort: () => ({ lean: () => ({ exec: async () => [] }) }) }),
    };
    const toolStatusUpdateCalls: Array<{ filter: any; update: any; options: any }> = [];
    const toolStatusModel: any = {
      updateOne: (filter: any, update: any, options: any) => {
        toolStatusUpdateCalls.push({ filter, update, options });
        return { exec: async () => undefined };
      },
    };
    const employeeModel: any = {
      find: () => ({ lean: () => ({ exec: async () => [] }) }),
    };
    const agentModel: any = {
      find: () => ({ lean: () => ({ exec: async () => [] }) }),
    };
    const service = new ConnectorClientService(model, internalApiClient, sessionModel, toolStatusModel, employeeModel, agentModel);
    return { service, store, updateCalls, toolStatusUpdateCalls };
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

  it('heartbeat：记录最近心跳时间与来源 IP', async () => {
    const { service, updateCalls } = buildService();
    const registered = await service.register('emp-a', 'w1');
    await service.heartbeat(registered.clientId, '1.2.3.4');
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0].filter).toEqual({ clientId: registered.clientId });
    expect(updateCalls[0].update.$set.lastHeartbeatAt).toBeInstanceOf(Date);
    expect(updateCalls[0].update.$set.ipAddress).toBe('1.2.3.4');
  });

  it('reportToolStatus：按 clientId upsert 并规范化工具状态行', async () => {
    const { service, toolStatusUpdateCalls } = buildService();
    await service.reportToolStatus('client-1', 'emp-a', [
      { id: 'codex', running: true, version: '1.0.0', lastCheckedAt: '2026-11-25T00:00:00.000Z' },
      { id: 'opencode', running: false },
      { id: '', running: true },
      { id: 'bad', running: 'yes' as any },
    ]);

    expect(toolStatusUpdateCalls).toHaveLength(1);
    expect(toolStatusUpdateCalls[0].filter).toEqual({ clientId: 'client-1' });
    expect(toolStatusUpdateCalls[0].options).toEqual({ upsert: true });
    expect(toolStatusUpdateCalls[0].update.$set.employeeId).toBe('emp-a');
    expect(toolStatusUpdateCalls[0].update.$set.tools).toEqual([
      { id: 'codex', running: true, version: '1.0.0', lastCheckedAt: '2026-11-25T00:00:00.000Z' },
      { id: 'opencode', running: false },
    ]);
    expect(toolStatusUpdateCalls[0].update.$setOnInsert.createdAt).toBeInstanceOf(Date);
  });

  it('listAll：仅展示发过心跳的 Rock；未绑定的 key 不展示', async () => {
    const { service } = buildService();
    await service.register('emp-a', 'macbook');
    // 未发过心跳 → 不展示
    const before = await service.listAll({});
    expect(before.total).toBe(0);

    // 发过心跳 → 展示，且在线/执行中派生字段正确
    const registered = [...(await service.listByEmployee('emp-a'))][0]!;
    await service.heartbeat(registered.clientId, '1.2.3.4');
    const after = await service.listAll({});
    expect(after.total).toBe(1);
    expect(after.items[0].name).toBe('macbook');
    expect(after.items[0].online).toBe(true);
    expect(after.items[0].executingTaskCount).toBe(0);
  });
});
