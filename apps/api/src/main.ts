import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { IncomingMessage, ServerResponse } from 'node:http';
import { AppModule } from './app.module';

export function configureApp(app: INestApplication) {
  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
    stopAtFirstError: true,
  }));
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
}

export async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app);
  /** Serve FE */
  const webRoot = process.env.WEB_ROOT;
  if (webRoot) {
    app.useStaticAssets(webRoot);
  }
  return app;
}

async function main() {
  const app = await createApp();
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
}

if (require.main === module) {
  void main();
}
