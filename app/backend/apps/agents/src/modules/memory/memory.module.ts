import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AgentMemory, AgentMemorySchema } from '@agent/schemas/agent-memory.schema';
import { AgentHandover, AgentHandoverSchema } from '@agent/schemas/agent-handover.schema';
import { Mem0Provider } from './providers/mem0.provider';
import { MemoryProviderRegistry } from './memory-provider.registry';
import { MemoryGuardrailService } from './memory-guardrail.service';
import { MemoryRouterService } from './memory-router.service';
import { MemoryWriteService } from './memory-write.service';
import { MemoryExportService } from './memory-export.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AgentMemory.name, schema: AgentMemorySchema },
      { name: AgentHandover.name, schema: AgentHandoverSchema },
    ]),
  ],
  providers: [
    Mem0Provider,
    MemoryProviderRegistry,
    MemoryGuardrailService,
    MemoryRouterService,
    MemoryWriteService,
    MemoryExportService,
  ],
  exports: [
    Mem0Provider,
    MemoryProviderRegistry,
    MemoryGuardrailService,
    MemoryRouterService,
    MemoryWriteService,
    MemoryExportService,
  ],
})
export class MemoryModule {}
