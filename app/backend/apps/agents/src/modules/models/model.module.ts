import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ModelService } from './model.service';
import { ModelController } from './model.controller';
import { ModelManagementController } from './model-management.controller';
import { ModelManagementService } from './model-management.service';
import { ModelRegistry, ModelRegistrySchema } from '../../schemas/model-registry.schema';
import { Provider, ProviderSchema } from '../../schemas/provider.schema';
import { ModelPricingService } from './model-pricing.service';
import { ProviderModule } from '../providers/provider.module';
import { ProxyModule } from '../proxy/proxy.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ModelRegistry.name, schema: ModelRegistrySchema },
      { name: Provider.name, schema: ProviderSchema },
    ]),
    ProviderModule,
    ProxyModule,
  ],
  controllers: [ModelController, ModelManagementController],
  providers: [ModelService, ModelManagementService, ModelPricingService],
  exports: [ModelService, ModelManagementService, ModelPricingService],
})
export class ModelModule {}