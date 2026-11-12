import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Provider, ProviderSchema } from '../../schemas/provider.schema';
import { ModelRegistry, ModelRegistrySchema } from '../../schemas/model-registry.schema';
import { ProvidersService } from './providers.service';
import { ProvidersController } from './providers.controller';
import { ProxyModule } from '../proxy/proxy.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Provider.name, schema: ProviderSchema },
      { name: ModelRegistry.name, schema: ModelRegistrySchema },
    ]),
    ProxyModule,
  ],
  controllers: [ProvidersController],
  providers: [ProvidersService],
  exports: [ProvidersService],
})
export class ProviderModule {}
