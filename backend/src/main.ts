import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { spawnSync } from 'child_process';
import { join, resolve } from 'path';
import { AppModule } from './app.module';

async function bootstrap() {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET must be set');
  }
  if (process.env.NODE_ENV === 'production' && process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production');
  }
  if (process.env.MYNAS_REQUIRE_MOUNTED_STORAGE === 'true') {
    if (process.platform !== 'linux') throw new Error('Mounted storage enforcement is available only on Linux appliances');
    const dataRoot = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
    const mountCheck = spawnSync('mountpoint', ['--quiet', dataRoot], { timeout: 5_000, windowsHide: true });
    if (mountCheck.error || mountCheck.status !== 0) {
      throw new Error('Configured MyNAS data root is not mounted; refusing to initialize application data on system storage');
    }
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.set('trust proxy', 1);
  // Set HSTS when served via HTTPS / TLS tunnel; optional strict remote HTTPS enforcement when owner enables MYNAS_ENFORCE_HTTPS_REMOTE=true
  app.use((req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) => {
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    const isHttps = req.secure || forwardedProto === 'https';
    if (isHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    } else if (process.env.MYNAS_ENFORCE_HTTPS_REMOTE === 'true') {
      const host = String(req.headers.host || '').toLowerCase();
      const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1') || host.startsWith('10.') || host.startsWith('192.168.') || host.includes('.local');
      if (!isLocal) {
        res.status(426).json({ statusCode: 426, message: 'HTTPS is required for remote access to MyNAS' });
        return;
      }
    }
    next();
  });
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          fontSrc: ["'self'", 'https:', 'data:'],
          formAction: ["'self'"],
          frameAncestors: ["'self'"],
          frameSrc: ["'self'", 'blob:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          mediaSrc: ["'self'", 'blob:'],
          objectSrc: ["'self'", 'blob:'],
          scriptSrc: ["'self'"],
          scriptSrcAttr: ["'none'"],
          styleSrc: ["'self'", 'https:', "'unsafe-inline'"],
          upgradeInsecureRequests: null,
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );
  const corsOrigins = process.env.CORS_ORIGIN?.split(',').map((origin) => origin.trim()).filter(Boolean);
  if (corsOrigins?.length) app.enableCors({ origin: corsOrigins, credentials: true });
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.useStaticAssets(process.env.MYNAS_WEB_ROOT ?? join(process.cwd(), '..', 'frontend', 'web'));
  app.setGlobalPrefix('api');
  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();
