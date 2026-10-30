import { OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
export declare class DatabaseService extends PrismaClient implements OnModuleDestroy {
    readonly required: boolean;
    health(): Promise<{
        configured: boolean;
        connected: boolean;
        mode: string;
        error?: undefined;
    } | {
        configured: boolean;
        connected: boolean;
        mode: string;
        error: string;
    }>;
    onModuleDestroy(): Promise<void>;
}
