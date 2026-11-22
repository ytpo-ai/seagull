import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { json, urlencoded } from 'express';
import { AgentsAppModule } from './app.module';
import { initializeNetworkProxy } from '@libs/infra';
import { HttpExceptionLoggingFilter } from './filters/http-exception-logging.filter';
import { ResponseInterceptor } from '../../../src/shared/common/interceptors/response.interceptor';

async function bootstrap() {
  await initializeNetworkProxy();

  const app = await NestFactory.create(AgentsAppModule);
  // 放宽 body 上限：Rock 网关会批量上报 session 事件，最大模型上下文约 2M tokens（≈8MB，×2 余量）。
  app.use(json({ limit: '16mb' }));
  app.use(urlencoded({ limit: '16mb', extended: true }));
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useGlobalFilters(new HttpExceptionLoggingFilter());

  app.setGlobalPrefix('api');

  const port = Number(process.env.AGENTS_PORT || 3002);
  await app.listen(port);
  console.log(`Agents service running on http://localhost:${port}`);
}

bootstrap();
