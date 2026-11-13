import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AgentApiKey, AgentApiKeySchema } from '../../schemas/agent-api-key.schema';
import { Agent, AgentSchema } from '../../schemas/agent.schema';
import { AgentApiKeyService } from './agent-api-key.service';
import { AgentApiKeyController } from './agent-api-key.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AgentApiKey.name, schema: AgentApiKeySchema },
      { name: Agent.name, schema: AgentSchema },
    ]),
  ],
  controllers: [AgentApiKeyController],
  providers: [AgentApiKeyService],
  exports: [AgentApiKeyService],
})
export class AgentApiKeyModule {}
