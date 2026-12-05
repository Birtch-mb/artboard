import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';

interface ErrorBody {
  statusCode: number;
  message: string | string[];
  error: string;
}

// Prisma known-request errors mapped to client-facing HTTP errors.
// (Prisma 5: findUniqueOrThrow/findFirstOrThrow throw P2025.)
const PRISMA_ERROR_MAP: Record<string, ErrorBody> = {
  P2025: { statusCode: HttpStatus.NOT_FOUND, error: 'Not Found', message: 'Resource not found' },
  P2002: { statusCode: HttpStatus.CONFLICT, error: 'Conflict', message: 'A record with these values already exists' },
  P2003: { statusCode: HttpStatus.CONFLICT, error: 'Conflict', message: 'Operation blocked by related records' },
  P2023: { statusCode: HttpStatus.BAD_REQUEST, error: 'Bad Request', message: 'Malformed identifier' },
};

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const where = `${request.method} ${request.originalUrl ?? request.url}`;

    const body = this.toErrorBody(exception);

    if (body.statusCode >= 500) {
      const err = exception instanceof Error ? exception : new Error(String(exception));
      this.logger.error(`${where} -> ${body.statusCode}: ${err.message}`, err.stack);
    } else if (!(exception instanceof HttpException)) {
      const code = exception instanceof Prisma.PrismaClientKnownRequestError ? exception.code : 'unknown';
      this.logger.warn(`${where} -> ${body.statusCode} (prisma ${code})`);
    }

    response.status(body.statusCode).json(body);
  }

  private toErrorBody(exception: unknown): ErrorBody {
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') {
        return { statusCode, message: res, error: exception.message };
      }
      const obj = res as Record<string, unknown>;
      return {
        statusCode,
        message: (obj.message as string | string[]) || exception.message,
        error: (obj.error as string) || exception.message,
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const mapped = PRISMA_ERROR_MAP[exception.code];
      if (mapped) return { ...mapped };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
      error: 'Internal Server Error',
    };
  }
}
