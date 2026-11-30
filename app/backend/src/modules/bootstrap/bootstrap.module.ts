import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SystemBootstrap, SystemBootstrapSchema } from '../../shared/schemas/system-bootstrap.schema';
import { ModelRegistry, ModelRegistrySchema } from '@agent/schemas/model-registry.schema';
import { BootstrapService } from './bootstrap.service';
import { BootstrapController } from './bootstrap.controller';

/**
 * 系统启动初始化（system/bootstrap）legacy 模块。
 * 提供引导状态/模型/团队模版/summary/命令下发 API；RedisService 由 @Global InfraModule 提供。
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SystemBootstrap.name, schema: SystemBootstrapSchema },
      { name: ModelRegistry.name, schema: ModelRegistrySchema },
    ]),
  ],
  controllers: [BootstrapController],
  providers: [BootstrapService],
  exports: [BootstrapService],
})
export class BootstrapModule {}
