import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './http-exception.filter.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableCors({ origin: ['http://localhost:5173'], methods: ['GET', 'POST'], allowedHeaders: ['Content-Type', 'x-request-id'], exposedHeaders: ['x-request-id'] });
  app.useGlobalFilters(app.get(HttpExceptionFilter));
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  }));

  const swagger = new DocumentBuilder()
    .setTitle('VisionCompare API')
    .setDescription('Image and video comparison gateway')
    .setVersion('1.0.0')
    .addTag('Health')
    .addTag('Comparisons')
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, swagger));

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  app.get(Logger).log(`VisionCompare API listening on ${port}`);
}
bootstrap();
