import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { RedisService } from '@libs/infra';
import {
  BOOTSTRAP_COMMAND_QUEUE_KEY,
  BOOTSTRAP_COMMAND_TYPES,
  BootstrapCommand,
  BootstrapCommandType,
  BootstrapStatus,
  resolveBootstrapStatus,
} from '@libs/common';
import { SystemBootstrap, SystemBootstrapDocument } from '../../../src/shared/schemas/system-bootstrap.schema';
import { Employee, EmployeeDocument } from '../../../src/shared/schemas/employee.schema';

@Injectable()
export class BootstrapService {
  constructor(
    @InjectModel(SystemBootstrap.name) private readonly bootstrapModel: Model<SystemBootstrapDocument>,
    @InjectModel(Employee.name) private readonly employeeModel: Model<EmployeeDocument>,
    private readonly redisService: RedisService,
  ) {}

  async getStatus(): Promise<{
    status: BootstrapStatus;
    seedManifestVersion?: number;
    currentManifestVersion: number;
    steps?: Record<string, unknown>;
    defaultModelId?: string;
    installedTeamTemplate?: string;
  }> {
    const record = await this.bootstrapModel.findOne({}).lean().exec();
    const adminCount = await this.employeeModel.countDocuments({ type: 'human', role: 'founder' }).exec();
    const currentManifestVersion = this.readManifestVersion();
    const status = resolveBootstrapStatus({
      hasAdmin: adminCount > 0,
      seedManifestVersion: record?.seedManifestVersion,
      currentManifestVersion,
    });
    return {
      status,
      seedManifestVersion: record?.seedManifestVersion,
      currentManifestVersion,
      steps: record?.steps,
      defaultModelId: record?.defaultModelId,
      installedTeamTemplate: record?.installedTeamTemplate,
    };
  }

  async dispatch(
    commandType: BootstrapCommandType,
    payload?: Record<string, unknown>,
  ): Promise<{ requestId: string; accepted: boolean }> {
    if (!BOOTSTRAP_COMMAND_TYPES.includes(commandType)) {
      throw new Error(`Unsupported command type: ${String(commandType)}`);
    }
    const command: BootstrapCommand = { requestId: randomUUID(), commandType, payload };
    const pushed = await this.redisService.lpush(BOOTSTRAP_COMMAND_QUEUE_KEY, JSON.stringify(command));
    return { requestId: command.requestId, accepted: pushed > 0 };
  }

  private readManifestVersion(): number {
    const cwd = process.cwd();
    const candidates = [resolve(cwd, '../data/seed/manifest.json'), resolve(cwd, 'app/data/seed/manifest.json')];
    for (const filePath of candidates) {
      if (!existsSync(filePath)) continue;
      try {
        const parsed = JSON.parse(readFileSync(filePath, 'utf-8')) as { version?: number };
        return Number(parsed?.version || 0);
      } catch {
        // try next candidate
      }
    }
    return 0;
  }
}
