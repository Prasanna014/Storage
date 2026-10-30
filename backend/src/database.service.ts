import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class DatabaseService extends PrismaClient implements OnModuleDestroy {
  readonly required = process.env.MYNAS_DATABASE_REQUIRED === 'true';

  async health() {
    if (!process.env.DATABASE_URL) return { configured: false, connected: false, mode: 'json-compatibility' };
    try {
      await this.$queryRaw`SELECT 1`;
      return { configured: true, connected: true, mode: 'postgresql' };
    } catch (error) {
      if (this.required) throw error;
      return { configured: true, connected: false, mode: 'json-compatibility', error: error instanceof Error ? error.message : 'database unavailable' };
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}