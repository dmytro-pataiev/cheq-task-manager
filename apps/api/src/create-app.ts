import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { IncomingMessage, ServerResponse } from 'node:http';
import { AppModule } from './app.module';

export async function createApp() {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('HTTP');

  app.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const started = performance.now();
    res.once('finish', () => {
      logger.log(JSON.stringify({
        method: req.method,
        path: req.url?.split('?')[0],
        statusCode: res.statusCode,
        durationMs: Math.round(performance.now() - started),
      }));
    });
    next();
  });

  return app;
}
