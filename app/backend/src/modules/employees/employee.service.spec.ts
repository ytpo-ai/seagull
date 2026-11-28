import { EmployeeService } from './employee.service';
import { OnboardingStatus } from '../../shared/schemas/employee-onboarding.schema';

describe('EmployeeService onboarding', () => {
  function buildService() {
    const onboardingStore = new Map<string, { employeeId: string; status: OnboardingStatus; assistantAgentId?: string }>();

    const onboardingModel: any = {
      create: async (input: any) => {
        const doc = { ...input };
        onboardingStore.set(doc.employeeId, doc);
        return doc;
      },
      findOne: ({ employeeId }: any) => ({
        exec: async () => {
          const rec = onboardingStore.get(employeeId);
          if (!rec) return null;
          return {
            ...rec,
            save: async function () {
              onboardingStore.set(employeeId, this);
              return this;
            },
          };
        },
        lean: () => ({
          exec: async () => {
            const rec = onboardingStore.get(employeeId);
            return rec ? { ...rec } : null;
          },
        }),
      }),
      updateOne: () => ({ exec: async () => ({}) }),
    };

    const employeeModel: any = {
      findOne: () => ({ exec: async () => null }),
      deleteMany: () => ({ exec: async () => ({ deletedCount: 0 }) }),
    };

    const agentClientService: any = {
      getAgent: async () => null,
      createAgent: async () => ({ id: 'agent-1' }),
    };

    const service = new EmployeeService(employeeModel, onboardingModel, {} as any, agentClientService, {} as any);
    return { service, onboardingStore };
  }

  it('transitions onboarding status and returns null for a missing record', async () => {
    const { service, onboardingStore } = buildService();
    onboardingStore.set('emp-1', { employeeId: 'emp-1', status: OnboardingStatus.PENDING });

    expect((await service.markOnboardingInProgress('emp-1'))?.status).toBe(OnboardingStatus.IN_PROGRESS);
    expect((await service.getOnboarding('emp-1'))?.status).toBe(OnboardingStatus.IN_PROGRESS);
    expect((await service.markOnboardingDone('emp-1'))?.status).toBe(OnboardingStatus.DONE);
    expect((await service.markOnboardingSkipped('emp-1'))?.status).toBe(OnboardingStatus.SKIPPED);
    expect(await service.markOnboardingDone('missing')).toBeNull();
  });
});
