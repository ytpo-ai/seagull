import { Injectable, Logger } from '@nestjs/common';
import { AgentConnector } from './contracts/agent-connector.interface';
import { InternalConnector } from './internal/internal.connector';

@Injectable()
export class ConnectorRegistry {
  private readonly logger = new Logger(ConnectorRegistry.name);
  private readonly connectors = new Map<string, AgentConnector>();

  constructor(internalConnector: InternalConnector) {
    this.register(internalConnector);
    this.logger.log(`Registered connector: ${internalConnector.id} (${internalConnector.transport})`);
  }

  /** 注册 connector；重复 id 直接抛错（启动期 fail-fast） */
  register(connector: AgentConnector): void {
    if (this.connectors.has(connector.id)) {
      throw new Error(`Duplicate connector id: ${connector.id}`);
    }
    this.connectors.set(connector.id, connector);
  }

  /** 按 id 解析；未注册抛错 */
  get(id: string): AgentConnector {
    const connector = this.connectors.get(String(id || '').trim());
    if (!connector) {
      throw new Error(`Unknown connector: ${id}`);
    }
    return connector;
  }

  has(id: string): boolean {
    return this.connectors.has(String(id || '').trim());
  }

  list(): AgentConnector[] {
    return [...this.connectors.values()];
  }
}
