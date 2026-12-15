import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly required = process.env.MYNAS_DATABASE_REQUIRED === 'true';
  private client?: PrismaClient;

  private getClient(): PrismaClient {
    if (!this.client) {
      const { PrismaClient: PrismaClientCtor } = require('@prisma/client') as typeof import('@prisma/client');
      this.client = new PrismaClientCtor();
    }
    return this.client;
  }

  async health() {
    if (!process.env.DATABASE_URL) return { configured: false, connected: false, mode: 'json-compatibility' };
    try {
      await this.getClient().$queryRaw`SELECT 1`;
      return { configured: true, connected: true, mode: 'postgresql' };
    } catch (error) {
      if (this.required) throw error;
      return { configured: true, connected: false, mode: 'json-compatibility', error: error instanceof Error ? error.message : 'database unavailable' };
    }
  }

  async onModuleDestroy() {
    await this.client?.$disconnect();
  }
}