import { Injectable, OnModuleInit } from '@nestjs/common';
import { MemoryProvider } from './contracts/memory-provider.interface';
import { Mem0Provider } from './providers/mem0.provider';

/**
 * MemoryProvider 注册表：注册 + 启动期 capabilities 校验（fail-fast，openrig 教训：不静默降级）。
 * 后续接入 native / memos / graphiti 等 provider 时在此处扩展注册。
 */
@Injectable()
export class MemoryProviderRegistry implements OnModuleInit {
  private readonly providers = new Map<string, MemoryProvider>();

  constructor(private readonly mem0Provider: Mem0Provider) {}

  onModuleInit(): void {
    this.register(this.mem0Provider);
  }

  register(provider: MemoryProvider): void {
    if (!provider?.id) {
      throw new Error('MemoryProvider must declare an id');
    }
    if (!provider.capabilities?.length) {
      throw new Error(`MemoryProvider "${provider.id}" must declare at least one capability (startup fail-fast)`);
    }
    this.providers.set(provider.id, provider);
  }

  get(id: string): MemoryProvider | undefined {
    return this.providers.get(id);
  }

  list(): MemoryProvider[] {
    return Array.from(this.providers.values());
  }
}
