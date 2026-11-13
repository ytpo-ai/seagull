import { Injectable, Logger } from '@nestjs/common';
import { ConnectorHarness } from '../contracts/harness.types';

/**
 * Harness 注册表（EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD §3.3）：按 connectorType 注册/解析。
 */
@Injectable()
export class ConnectorHarnessRegistry {
  private readonly logger = new Logger(ConnectorHarnessRegistry.name);
  private readonly harnesses = new Map<string, ConnectorHarness>();

  register(harness: ConnectorHarness): void {
    const key = String(harness.connectorType || '').trim();
    if (!key) {
      throw new Error('Harness connectorType is required');
    }
    if (this.harnesses.has(key)) {
      throw new Error(`Duplicate harness connectorType: ${key}`);
    }
    this.harnesses.set(key, harness);
    this.logger.log(`Registered harness: ${key} (${harness.transport})`);
  }

  get(connectorType: string): ConnectorHarness {
    const key = String(connectorType || '').trim();
    const harness = this.harnesses.get(key);
    if (!harness) {
      throw new Error(`Unknown harness: ${connectorType}`);
    }
    return harness;
  }

  has(connectorType: string): boolean {
    return this.harnesses.has(String(connectorType || '').trim());
  }

  list(): ConnectorHarness[] {
    return [...this.harnesses.values()];
  }
}
