import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import { HealthController } from './health.controller.js';
import { ComparisonController } from './comparison.controller.js';
import { HttpExceptionFilter } from './http-exception.filter.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
        genReqId: (req, res) => {
          const supplied = req.headers['x-request-id']?.toString();
          const id = supplied && /^[a-zA-Z0-9._-]{1,128}$/.test(supplied)
            ? supplied : randomUUID();
          res.setHeader('x-request-id', id);
          return id;
        },
        customProps: (req) => ({
          service: 'visioncompare-api',
          requestId: req.id,
        }),
        redact: {
          paths: ['req.headers.authorization', 'req.headers.cookie'],
          censor: '[REDACTED]',
        },
      },
    }),
  ],
  controllers: [HealthController, ComparisonController],
  providers: [HttpExceptionFilter],
})
export class AppModule {}
