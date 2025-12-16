import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);
  const logger = new Logger('Bootstrap');

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Enable CORS
  const corsOrigin = configService.get<string>(
    'CORS_ORIGIN',
    'http://localhost:3000',
  );
  app.enableCors({
    origin: corsOrigin.split(','),
    credentials: true,
  });

  // Global prefix
  const apiPrefix = configService.get<string>('API_PREFIX', 'api/v1');
  app.setGlobalPrefix(apiPrefix);

  // Swagger Configuration
  const config = new DocumentBuilder()
    .setTitle('MPC Coordinator API')
    .setDescription('Multi-Party Computation Coordinator for secure address generation and key management')
    .setVersion('2.0.0')
    .addTag('Secure Coordinator', 'Public-key-only address generation endpoints')
    .addTag('Health', 'Health check and status endpoints')
    .addServer(`http://localhost:${configService.get<number>('PORT', 3000)}`, 'Local development server')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup(`${apiPrefix}/docs`, app, document, {
    customSiteTitle: 'MPC Coordinator API Documentation',
    customfavIcon: '/favicon.ico',
    customCss: '.swagger-ui .topbar { display: none }',
  });

  const port = configService.get<number>('PORT', 3000);


  logger.log(
    `🚀 MPC Coordinator running on: http://localhost:${port}/${apiPrefix}`,
  );
  logger.log(
    `📊 Health check: http://localhost:${port}/${apiPrefix}/secure-coordinator/health`,
  );
  logger.log(
    `📋 Status: http://localhost:${port}/${apiPrefix}/secure-coordinator/status`,
  );
  logger.log(
    `📚 API Documentation: http://localhost:${port}/${apiPrefix}/docs`,
  );

  app.enableShutdownHooks();
  await app.listen(port);
}

bootstrap().catch((error) => {
  console.error('Failed to start MPC Coordinator:', error);
  process.exit(1);
});
