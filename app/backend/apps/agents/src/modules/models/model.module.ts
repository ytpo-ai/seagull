import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ModelService } from './model.service';
import { ModelManagementController } from './model-management.controller';
import { ModelManagementService } from './model-management.service';
import { ModelRegistry, ModelRegistrySchema } from '../../schemas/model-registry.schema';
import { Provider, ProviderSchema } from '../../schemas/provider.schema';
import { ModelProviderWhitelist, ModelProviderWhitelistSchema } from '../../schemas/model-provider-whitelist.schema';
import { ModelPricingService } from './model-pricing.service';
import { ProviderModule } from '../providers/provider.module';
import { ProxyModule } from '../proxy/proxy.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ModelRegistry.name, schema: ModelRegistrySchema },
      { name: Provider.name, schema: ProviderSchema },
      { name: ModelProviderWhitelist.name, schema: ModelProviderWhitelistSchema },
    ]),
    ProviderModule,
    ProxyModule,
  ],
  controllers: [ModelManagementController],
  providers: [ModelService, ModelManagementService, ModelPricingService],
  exports: [ModelService, ModelManagementService, ModelPricingService],
})
export class ModelModule {}