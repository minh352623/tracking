import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // Swagger API Documentation
  const config = new DocumentBuilder()
    .setTitle('Video Recommendation System API')
    .setDescription('API for tracking video events and getting personalized recommendations')
    .setVersion('1.0')
    .addBasicAuth(
      {
        type: 'http',
        scheme: 'basic',
        description: 'Enter your username and password',
      },
      'basic-auth',
    )
    .addTag('Events', 'Event tracking endpoints')
    .addTag('Recommendations', 'Recommendation endpoints')
    .addTag('Health', 'Health check endpoints')
    .addTag('DLQ Management', 'Dead Letter Queue management - retry, list, delete failed events')
    .addTag('Tracing', 'OpenTelemetry-compatible tracing - debug event flow end-to-end')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);

  const port = process.env.PORT || 3000;
  await app.listen(port);

  logger.log(`🚀 Application is running on: http://localhost:${port}`);
  logger.log(`📚 Swagger documentation: http://localhost:${port}/api`);
}

bootstrap();
