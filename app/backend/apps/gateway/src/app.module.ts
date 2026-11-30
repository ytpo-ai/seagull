import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { InfraModule } from '@libs/infra';
import { GatewayController } from './gateway.controller';
import { GatewayV1Controller } from './gateway-v1.controller';
import { GatewayProxyService } from './gateway-proxy.service';
import { GatewayAuthGuard } from './gateway-auth.guard';
import { BootstrapController } from './bootstrap.controller';
import { BootstrapService } from './bootstrap.service';
import databaseConfig from '../../../src/config/database.config';
import { OperationLog, OperationLogSchema } from '../../../src/shared/schemas/operation-log.schema';
import { Employee, EmployeeSchema } from '../../../src/shared/schemas/employee.schema';
import { ProjectApiKey, ProjectApiKeySchema } from '../../../src/shared/schemas/project-api-key.schema';
import { SystemBootstrap, SystemBootstrapSchema } from '../../../src/shared/schemas/system-bootstrap.schema';
import { ModelRegistry, ModelRegistrySchema } from '../../agents/src/schemas/model-registry.schema';

@Module({
  imports: [
    InfraModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.development', '.env'],
      load: [databaseConfig],
    }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => {
        const dbConfig = configService.get('database');
        return {
          uri: dbConfig.uri,
          ...dbConfig.options,
        };
      },
      inject: [ConfigService],
    }),
    MongooseModule.forFeature([
      { name: OperationLog.name, schema: OperationLogSchema },
      { name: Employee.name, schema: EmployeeSchema },
      { name: ProjectApiKey.name, schema: ProjectApiKeySchema },
      { name: SystemBootstrap.name, schema: SystemBootstrapSchema },
      { name: ModelRegistry.name, schema: ModelRegistrySchema },
    ]),
  ],
  // 注意顺序：BootstrapController 必须在 GatewayController 之前注册，
  // 否则 GatewayController 的 `@All('*')` 兜底代理会先匹配 /api/bootstrap/*，
  // 导致登录页 BootstrapGate 请求 /api/bootstrap/status 被 GatewayAuthGuard 拦截返回 401，
  // 前端 axios 401 拦截器又跳回 /login，形成反复刷新。
  controllers: [BootstrapController, GatewayController, GatewayV1Controller],
  providers: [GatewayProxyService, GatewayAuthGuard, BootstrapService],
})
export class GatewayAppModule {}
