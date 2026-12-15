import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { Request, Response } from 'express';

type RequestWithId = Request & { id?: string };

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(HttpExceptionFilter.name);
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<RequestWithId>();
    const response = http.getResponse<Response>();

    const statusCode = exception instanceof HttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse = exception instanceof HttpException
      ? exception.getResponse()
      : null;

    const message = typeof exceptionResponse === 'string'
      ? exceptionResponse
      : statusCode >= 500
        ? 'Internal server error'
        : 'Request failed';

    const requestId = request.id
      ?? response.getHeader('x-request-id')?.toString()
      ?? 'unknown';

    if (statusCode >= 500) {
      this.logger.error({
        err: exception,
        requestId,
        method: request.method,
        url: request.url,
        statusCode,
      }, `${request.method} ${request.url} - ${statusCode}`);
    }

    response.status(statusCode).json({
      success: false,
      statusCode,
      error: {
        code: this.errorCode(statusCode),
        message,
      },
      timestamp: new Date().toISOString(),
      path: request.url,
      requestId,
    });
  }

  private errorCode(statusCode: number): string {
    const codes: Record<number, string> = {
      400: 'VALIDATION_ERROR',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      413: 'PAYLOAD_TOO_LARGE',
      415: 'UNSUPPORTED_MEDIA_TYPE',
      429: 'RATE_LIMIT_EXCEEDED',
    };
    return codes[statusCode] ?? (statusCode >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_FAILED');
  }
}
